import { writeFile } from "fs/promises";
import * as path from "path";
import type { ProcessedFile, RunStats } from "../types/Configuration";
import { makeAnchor } from "./MarkdownGenerator";

export interface ManifestOutput {
  manifest?: string;
  summary?: string;
  searchIndex?: string;
}

export class ManifestService {
  static async writeManifest(outputDir: string, projectName: string, files: ProcessedFile[]): Promise<string> {
    const target = path.join(outputDir, `${projectName}.manifest.json`);
    const data = {
      project: projectName,
      generatedAt: new Date().toISOString(),
      files: files
        .filter((f) => !f.skipped)
        .map((f) => ({
          path: f.relPath,
          language: f.language,
          size: f.size,
          mtime: new Date(f.mtimeMs).toISOString(),
          lines: f.lines,
          words: f.words,
          sha256: f.sha256,
          chunk: f.chunk,
        })),
    };
    await writeFile(target, JSON.stringify(data, null, 2), "utf8");
    return target;
  }

  static async writeSummary(outputDir: string, projectName: string, stats: RunStats): Promise<string> {
    const target = path.join(outputDir, `${projectName}.summary.json`);
    await writeFile(target, JSON.stringify(stats, null, 2), "utf8");
    return target;
  }

  static async writeSearchIndex(outputDir: string, projectName: string, files: ProcessedFile[]): Promise<string> {
    const target = path.join(outputDir, `${projectName}.index.json`);
    const entries: Array<{ symbol: string; path: string; anchor: string; chunk?: number }> = [];
    for (const f of files) {
      if (f.skipped) continue;
      const anchor = makeAnchor(f.relPath);
      entries.push({ symbol: f.relPath, path: f.relPath, anchor, chunk: f.chunk });
      for (const sym of f.symbols ?? []) {
        entries.push({ symbol: sym, path: f.relPath, anchor, chunk: f.chunk });
      }
    }
    await writeFile(target, JSON.stringify({ project: projectName, entries }, null, 2), "utf8");
    return target;
  }
}