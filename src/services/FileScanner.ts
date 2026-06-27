import { opendir, realpath } from "fs/promises";
import * as path from "path";
import type * as vscode from "vscode";
import type { Configuration, FileEntry } from "../types/Configuration";
import { IgnoreService, BUILTIN_IGNORE } from "./IgnoreService";
import { detectLanguage, isBinaryFile, safeStat, toPosix } from "../utils/FileUtils";
import { Logger } from "../utils/Logger";
import { throwIfCancelled } from "../utils/Cancellation";

export interface ScanProgress {
  filesSeen: number;
  bytesSeen: number;
  currentPath: string;
}

export interface ScanCallbacks {
  onFile?: (entry: FileEntry) => Promise<void> | void;
  onSkip?: (entry: FileEntry) => void;
  onDir?: (relPath: string) => void;
  onProgress?: (progress: ScanProgress) => void;
}

export class FileScanner {
  private readonly visitedRealDirs = new Set<string>();
  private filesSeen = 0;
  private bytesSeen = 0;
  private dirsSeen = 0;
  private lastProgressAt = 0;

  constructor(
    private readonly root: string,
    private readonly config: Configuration,
    private readonly token?: vscode.CancellationToken,
  ) {}

  get stats(): { files: number; dirs: number; bytes: number } {
    return { files: this.filesSeen, dirs: this.dirsSeen, bytes: this.bytesSeen };
  }

  async scan(callbacks: ScanCallbacks = {}): Promise<void> {
    const ignore = new IgnoreService(BUILTIN_IGNORE, this.config.ignorePatterns);
    if (this.config.useGitignore) {
      await ignore.loadGitignore(this.root, "");
    }
    Logger.info(`Scanning folder: ${this.root}`);
    await this.walk(this.root, "", ignore, callbacks);
    Logger.info(`Scan complete: ${this.filesSeen} files / ${this.dirsSeen} directories`);
  }

  private async walk(
    absDir: string,
    relDir: string,
    ignore: IgnoreService,
    cb: ScanCallbacks,
  ): Promise<void> {
    throwIfCancelled(this.token);

    if (this.config.followSymlinks) {
      try {
        const real = await realpath(absDir);
        if (this.visitedRealDirs.has(real)) {
          Logger.warn(`Skipping recursive symlink: ${absDir}`);
          return;
        }
        this.visitedRealDirs.add(real);
      } catch {
        /* ignore */
      }
    }

    this.dirsSeen++;
    cb.onDir?.(relDir);

    if (this.config.useGitignore && relDir !== "") {
      await ignore.loadGitignore(absDir, relDir);
    }

    let dir;
    try {
      dir = await opendir(absDir);
    } catch (err) {
      Logger.warn(`Cannot open directory ${absDir}: ${(err as Error).message}`);
      return;
    }

    for await (const ent of dir) {
      throwIfCancelled(this.token);
      const name = ent.name;
      if (!this.config.includeHidden && name.startsWith(".") && name !== ".gitignore" && name !== ".env" && name !== ".editorconfig") {
        continue;
      }
      const absChild = path.join(absDir, name);
      const relChild = relDir ? `${relDir}/${name}` : name;

      const isSymlink = ent.isSymbolicLink();
      if (isSymlink && !this.config.followSymlinks) {
        Logger.info(`Skipping symlink: ${relChild}`);
        continue;
      }

      // For symlinks we need to stat() to know if target is a dir/file.
      let isDir = ent.isDirectory();
      let isFile = ent.isFile();
      if (isSymlink) {
        const st = await safeStat(absChild);
        if (!st) continue;
        // Re-stat through symlink resolution
        try {
          const real = await realpath(absChild);
          const realStat = await safeStat(real);
          if (!realStat) continue;
          const fsStat = await import("fs/promises").then((m) => m.stat(absChild));
          isDir = fsStat.isDirectory();
          isFile = fsStat.isFile();
        } catch {
          continue;
        }
      }

      if (ignore.isIgnored(relChild, isDir)) {
        Logger.info(`Skipping ignored: ${relChild}`);
        continue;
      }

      if (isDir) {
        await this.walk(absChild, relChild, ignore, cb);
      } else if (isFile) {
        await this.handleFile(absChild, relChild, cb);
        if (this.filesSeen >= this.config.maxFiles) {
          Logger.warn(`Reached maxFiles limit (${this.config.maxFiles}); stopping scan.`);
          return;
        }
      }
    }
  }

  private async handleFile(absPath: string, relPath: string, cb: ScanCallbacks): Promise<void> {
    const st = await safeStat(absPath);
    if (!st) return;

    const language = detectLanguage(absPath);
    const base: FileEntry = {
      absPath,
      relPath: toPosix(relPath),
      size: st.size,
      mtimeMs: st.mtimeMs,
      language,
      fence: "```",
      isBinary: false,
    };

    if (st.size > this.config.maxFileSize) {
      Logger.info(`Skipping large file (${st.size} > ${this.config.maxFileSize}): ${relPath}`);
      cb.onSkip?.({ ...base, skipped: "too-large" });
      return;
    }

    const binary = this.config.skipBinary ? await isBinaryFile(absPath) : false;
    if (binary) {
      Logger.info(`Skipping binary: ${relPath}`);
      cb.onSkip?.({ ...base, isBinary: true, skipped: "binary" });
      return;
    }

    this.filesSeen++;
    this.bytesSeen += st.size;
    Logger.info(`Reading file: ${relPath} (${st.size} bytes)`);

    await cb.onFile?.(base);

    const now = Date.now();
    if (now - this.lastProgressAt > 100) {
      this.lastProgressAt = now;
      cb.onProgress?.({ filesSeen: this.filesSeen, bytesSeen: this.bytesSeen, currentPath: relPath });
    }
  }
}