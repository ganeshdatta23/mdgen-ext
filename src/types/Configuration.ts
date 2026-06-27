/**
 * Strongly-typed configuration & domain types for Project To Markdown.
 */

export interface Configuration {
  maxFileSize: number;
  includeHidden: boolean;
  generateStats: boolean;
  generateTree: boolean;
  ignorePatterns: string[];
  followSymlinks: boolean;
  maxFiles: number;
  skipBinary: boolean;
  useGitignore: boolean;
  chunkSizeMb: number;
  includeHashes: boolean;
  includeLineCounts: boolean;
  includeWordCounts: boolean;
  incremental: boolean;
  extractSymbols: boolean;
  analyzeDependencies: boolean;
  writeManifest: boolean;
  writeSummary: boolean;
  writeSearchIndex: boolean;
}

export interface FileEntry {
  /** Absolute path on disk. */
  absPath: string;
  /** Forward-slash path relative to the scan root. */
  relPath: string;
  size: number;
  mtimeMs: number;
  language: string;
  fence: string;
  isBinary: boolean;
  /** Reason a file was skipped (set only when skipped). */
  skipped?: SkipReason;
}

export type SkipReason =
  | "binary"
  | "too-large"
  | "ignored"
  | "symlink"
  | "read-error"
  | "max-files";

export interface DirEntry {
  relPath: string;
  name: string;
  children: Array<DirEntry | FileEntry>;
}

export interface ProcessedFile extends FileEntry {
  lines?: number;
  words?: number;
  sha256?: string;
  symbols?: string[];
  chunk?: number;
}

export interface RunStats {
  totalFiles: number;
  totalDirs: number;
  totalSize: number;
  includedFiles: number;
  skippedFiles: number;
  binaryFiles: number;
  largestFile?: { relPath: string; size: number };
  smallestFile?: { relPath: string; size: number };
  averageSize: number;
  languageBreakdown: Record<string, { files: number; bytes: number }>;
  elapsedMs: number;
  filesPerSec: number;
  chunks: string[];
}

export interface RunOptions {
  sourceDir: string;
  outputDir: string;
  projectName: string;
  config: Configuration;
}