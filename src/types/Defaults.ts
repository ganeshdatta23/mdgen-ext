import type { Configuration } from "./Configuration";

export const DEFAULT_CONFIG: Configuration = {
  maxFileSize: 5 * 1024 * 1024,
  includeHidden: false,
  generateStats: true,
  generateTree: true,
  ignorePatterns: [],
  followSymlinks: false,
  maxFiles: 100_000,
  skipBinary: true,
  useGitignore: true,
  chunkSizeMb: 50,
  includeHashes: false,
  includeLineCounts: true,
  includeWordCounts: false,
  incremental: false,
  extractSymbols: true,
  analyzeDependencies: true,
  writeManifest: true,
  writeSummary: true,
  writeSearchIndex: false,
};