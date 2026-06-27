import { createReadStream, createWriteStream, WriteStream } from "fs";
import { mkdir } from "fs/promises";
import { createHash } from "crypto";
import * as path from "path";
import type * as vscode from "vscode";
import type {
  Configuration,
  FileEntry,
  ProcessedFile,
  RunStats,
} from "../types/Configuration";
import { formatBytes, formatDuration, pickFence } from "../utils/FileUtils";
import { SymbolExtractor } from "./SymbolExtractor";
import { throwIfCancelled } from "../utils/Cancellation";
import { Logger } from "../utils/Logger";
import type { DependencySummary } from "./DependencyAnalyzer";
import { IncrementalCache } from "./IncrementalCache";

export interface GeneratorInputs {
  projectName: string;
  sourceDir: string;
  outputDir: string;
  config: Configuration;
  treeText?: string;
  dependencies?: DependencySummary[];
  cache?: IncrementalCache;
  token?: vscode.CancellationToken;
}

export interface GeneratorResult {
  chunks: string[];
  processed: ProcessedFile[];
  stats: RunStats;
}

/**
 * Streams Markdown to disk. Never accumulates file contents in memory beyond
 * a single file at a time; chunks the output when chunkSizeMb > 0.
 */
export class MarkdownGenerator {
  private currentStream: WriteStream | undefined;
  private currentBytes = 0;
  private chunkIndex = 0;
  private readonly chunks: string[] = [];
  private readonly processed: ProcessedFile[] = [];
  private readonly start = Date.now();
  private headerBuffer = "";

  constructor(private readonly input: GeneratorInputs) {}

  private chunkLimitBytes(): number {
    return this.input.config.chunkSizeMb > 0
      ? this.input.config.chunkSizeMb * 1024 * 1024
      : Number.POSITIVE_INFINITY;
  }

  async begin(): Promise<void> {
    await mkdir(this.input.outputDir, { recursive: true });
    this.openNextChunk();
    await this.writeHeader();
  }

  private chunkPath(idx: number): string {
    const base = this.input.projectName;
    if (this.input.config.chunkSizeMb <= 0) {
      return path.join(this.input.outputDir, `${base}.md`);
    }
    if (idx === 0 && this.chunks.length === 0) {
      // Tentatively single-file; will be renamed if a second chunk opens.
      return path.join(this.input.outputDir, `${base}.md`);
    }
    return path.join(this.input.outputDir, `${base}.part${idx + 1}.md`);
  }

  private openNextChunk(): void {
    const target = this.chunkPath(this.chunkIndex);
    this.currentStream = createWriteStream(target, { encoding: "utf8" });
    this.currentBytes = 0;
    this.chunks.push(target);
  }

  private async write(s: string): Promise<void> {
    if (!this.currentStream) throw new Error("Generator not initialized");
    const buf = Buffer.from(s, "utf8");
    if (!this.currentStream.write(buf)) {
      await new Promise<void>((resolve) => this.currentStream!.once("drain", resolve));
    }
    this.currentBytes += buf.byteLength;
  }

  private closeChunk(): Promise<void> {
    const s = this.currentStream;
    if (!s) return Promise.resolve();
    this.currentStream = undefined;
    return new Promise<void>((resolve, reject) => {
      s.end((err: unknown) => (err ? reject(err) : resolve()));
    });
  }

  private async rotateIfNeeded(): Promise<void> {
    if (this.currentBytes < this.chunkLimitBytes()) return;
    await this.closeChunk();
    this.chunkIndex++;
    // If this is the first rotation, rename the original ".md" -> ".part1.md".
    if (this.chunkIndex === 1 && this.chunks.length === 1) {
      const first = this.chunks[0];
      const renamed = path.join(this.input.outputDir, `${this.input.projectName}.part1.md`);
      if (first !== renamed) {
        const fs = await import("fs/promises");
        await fs.rename(first, renamed);
        this.chunks[0] = renamed;
      }
    }
    this.openNextChunk();
    await this.write(`# ${this.input.projectName} — Part ${this.chunkIndex + 1}\n\n`);
    await this.write(this.headerBuffer);
  }

  private async writeHeader(): Promise<void> {
    const now = new Date();
    const header =
      `> Continued document. Header metadata is repeated at the top of every chunk.\n\n` +
      `**Project:** \`${this.input.projectName}\`  \n` +
      `**Source:** \`${this.input.sourceDir}\`  \n` +
      `**Generated:** ${now.toISOString()}  \n\n`;
    this.headerBuffer = header;

    await this.write(`# ${this.input.projectName}\n\n`);
    await this.write(`Generated on ${now.toISOString()}\n\n`);
    await this.write(`- **Source folder:** \`${this.input.sourceDir}\`\n`);
    await this.write(`- **Output folder:** \`${this.input.outputDir}\`\n\n`);
    await this.writeDependencies();
    if (this.input.config.generateTree && this.input.treeText) {
      await this.write(`## Directory Structure\n\n`);
      const fence = "```";
      await this.write(`${fence}text\n${this.input.treeText}\n${fence}\n\n`);
    }
    await this.write(`## Files\n\n`);
  }

  private async writeDependencies(): Promise<void> {
    const deps = this.input.dependencies;
    if (!deps || deps.length === 0) return;
    await this.write(`## Dependencies\n\n`);
    for (const d of deps) {
      await this.write(`### ${d.ecosystem} — \`${d.manifest}\`\n\n`);
      const dep = d.dependencies ?? {};
      const dev = d.devDependencies ?? {};
      const all = Object.keys(dep).length + Object.keys(dev).length;
      if (all === 0) {
        await this.write(`_No dependencies declared._\n\n`);
        continue;
      }
      if (Object.keys(dep).length) {
        await this.write(`**runtime**\n\n`);
        for (const [k, v] of Object.entries(dep)) await this.write(`- \`${k}\` ${v}\n`);
        await this.write(`\n`);
      }
      if (Object.keys(dev).length) {
        await this.write(`**dev**\n\n`);
        for (const [k, v] of Object.entries(dev)) await this.write(`- \`${k}\` ${v}\n`);
        await this.write(`\n`);
      }
    }
  }

  async addFile(entry: FileEntry): Promise<void> {
    throwIfCancelled(this.input.token);
    const content = await this.readFile(entry);
    if (content === undefined) {
      this.processed.push({ ...entry, skipped: "read-error" });
      return;
    }

    const fence = pickFence(content);
    const lines = this.input.config.includeLineCounts ? countLines(content) : undefined;
    const words = this.input.config.includeWordCounts ? countWords(content) : undefined;
    const sha256 = this.input.config.includeHashes
      ? createHash("sha256").update(content).digest("hex")
      : undefined;
    const symbols =
      this.input.config.extractSymbols && entry.language !== "text"
        ? SymbolExtractor.extract(entry.language, content)
        : undefined;

    if (this.input.cache) {
      this.input.cache.set(entry.relPath, { mtimeMs: entry.mtimeMs, size: entry.size, sha256 });
    }

    const anchor = makeAnchor(entry.relPath);
    await this.write(`<a id="${anchor}"></a>\n`);
    await this.write(`### \`${entry.relPath}\`\n\n`);
    await this.write(`| Property | Value |\n| --- | --- |\n`);
    await this.write(`| Language | ${entry.language} |\n`);
    await this.write(`| Path | \`${entry.relPath}\` |\n`);
    await this.write(`| Size | ${formatBytes(entry.size)} |\n`);
    await this.write(`| Modified | ${new Date(entry.mtimeMs).toISOString()} |\n`);
    if (lines !== undefined) await this.write(`| Lines | ${lines} |\n`);
    if (words !== undefined) await this.write(`| Words | ${words} |\n`);
    if (sha256) await this.write(`| SHA-256 | \`${sha256}\` |\n`);
    await this.write(`\n`);
    if (symbols && symbols.length) {
      await this.write(`**Symbols:** ${symbols.map((s) => `\`${s}\``).join(", ")}\n\n`);
    }
    await this.write(`${fence}${entry.language}\n`);
    await this.write(content);
    if (!content.endsWith("\n")) await this.write(`\n`);
    await this.write(`${fence}\n\n`);

    this.processed.push({
      ...entry,
      lines,
      words,
      sha256,
      symbols,
      chunk: this.chunkIndex,
    });

    await this.rotateIfNeeded();
  }

  private readFile(entry: FileEntry): Promise<string | undefined> {
    return new Promise((resolve) => {
      const chunks: Buffer[] = [];
      let total = 0;
      const s = createReadStream(entry.absPath);
      s.on("data", (c) => {
        const buf = c as Buffer;
        chunks.push(buf);
        total += buf.byteLength;
      });
      s.on("end", () => {
        try {
          resolve(Buffer.concat(chunks, total).toString("utf8"));
        } catch (e) {
          Logger.warn(`Decode error for ${entry.relPath}: ${(e as Error).message}`);
          resolve(undefined);
        }
      });
      s.on("error", (e) => {
        Logger.warn(`Read error for ${entry.relPath}: ${e.message}`);
        resolve(undefined);
      });
    });
  }

  async finish(extra: {
    totalDirs: number;
    skippedFiles: number;
    binaryFiles: number;
  }): Promise<GeneratorResult> {
    const stats = this.computeStats(extra);
    if (this.input.config.generateStats) {
      await this.writeStats(stats);
    }
    await this.closeChunk();
    return { chunks: [...this.chunks], processed: this.processed, stats };
  }

  private computeStats(extra: {
    totalDirs: number;
    skippedFiles: number;
    binaryFiles: number;
  }): RunStats {
    let totalSize = 0;
    const langs: Record<string, { files: number; bytes: number }> = {};
    let largest: { relPath: string; size: number } | undefined;
    let smallest: { relPath: string; size: number } | undefined;
    for (const f of this.processed) {
      if (f.skipped) continue;
      totalSize += f.size;
      const lang = (langs[f.language] ??= { files: 0, bytes: 0 });
      lang.files++;
      lang.bytes += f.size;
      if (!largest || f.size > largest.size) largest = { relPath: f.relPath, size: f.size };
      if (!smallest || f.size < smallest.size) smallest = { relPath: f.relPath, size: f.size };
    }
    const included = this.processed.filter((f) => !f.skipped).length;
    const elapsed = Date.now() - this.start;
    return {
      totalFiles: this.processed.length,
      totalDirs: extra.totalDirs,
      totalSize,
      includedFiles: included,
      skippedFiles: extra.skippedFiles,
      binaryFiles: extra.binaryFiles,
      largestFile: largest,
      smallestFile: smallest,
      averageSize: included > 0 ? Math.round(totalSize / included) : 0,
      languageBreakdown: langs,
      elapsedMs: elapsed,
      filesPerSec: elapsed > 0 ? +(included / (elapsed / 1000)).toFixed(2) : included,
      chunks: [...this.chunks],
    };
  }

  private async writeStats(s: RunStats): Promise<void> {
    await this.write(`\n---\n\n## Statistics\n\n`);
    await this.write(`- **Files included:** ${s.includedFiles}\n`);
    await this.write(`- **Files skipped:** ${s.skippedFiles}\n`);
    await this.write(`- **Binary files skipped:** ${s.binaryFiles}\n`);
    await this.write(`- **Directories:** ${s.totalDirs}\n`);
    await this.write(`- **Total size:** ${formatBytes(s.totalSize)}\n`);
    await this.write(`- **Average size:** ${formatBytes(s.averageSize)}\n`);
    if (s.largestFile) await this.write(`- **Largest:** \`${s.largestFile.relPath}\` (${formatBytes(s.largestFile.size)})\n`);
    if (s.smallestFile) await this.write(`- **Smallest:** \`${s.smallestFile.relPath}\` (${formatBytes(s.smallestFile.size)})\n`);
    await this.write(`- **Elapsed:** ${formatDuration(s.elapsedMs)}\n`);
    await this.write(`- **Throughput:** ${s.filesPerSec} files/sec\n\n`);
    await this.write(`### Language Breakdown\n\n| Language | Files | Bytes |\n| --- | ---: | ---: |\n`);
    const rows = Object.entries(s.languageBreakdown).sort((a, b) => b[1].bytes - a[1].bytes);
    for (const [lang, info] of rows) {
      await this.write(`| ${lang} | ${info.files} | ${formatBytes(info.bytes)} |\n`);
    }
    await this.write(`\n`);
  }
}

function countLines(s: string): number {
  if (s.length === 0) return 0;
  let n = 1;
  for (let i = 0; i < s.length; i++) if (s.charCodeAt(i) === 10) n++;
  return n;
}

function countWords(s: string): number {
  const m = s.match(/\S+/g);
  return m ? m.length : 0;
}

export function makeAnchor(relPath: string): string {
  return `file-${relPath.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "")}`;
}