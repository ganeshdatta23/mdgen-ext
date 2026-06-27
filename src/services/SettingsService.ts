import * as vscode from "vscode";
import type { Configuration } from "../types/Configuration";
import { DEFAULT_CONFIG } from "../types/Defaults";

export { DEFAULT_CONFIG };

export class SettingsService {
  static load(): Configuration {
    const c = vscode.workspace.getConfiguration("projectToMarkdown");
    const get = <T,>(key: keyof Configuration, fallback: T): T =>
      (c.get<T>(key as string) ?? fallback) as T;
    return {
      maxFileSize:         get("maxFileSize",         DEFAULT_CONFIG.maxFileSize),
      includeHidden:       get("includeHidden",       DEFAULT_CONFIG.includeHidden),
      generateStats:       get("generateStats",       DEFAULT_CONFIG.generateStats),
      generateTree:        get("generateTree",        DEFAULT_CONFIG.generateTree),
      ignorePatterns:      get("ignorePatterns",      DEFAULT_CONFIG.ignorePatterns),
      followSymlinks:      get("followSymlinks",      DEFAULT_CONFIG.followSymlinks),
      maxFiles:            get("maxFiles",            DEFAULT_CONFIG.maxFiles),
      skipBinary:          get("skipBinary",          DEFAULT_CONFIG.skipBinary),
      useGitignore:        get("useGitignore",        DEFAULT_CONFIG.useGitignore),
      chunkSizeMb:         get("chunkSizeMb",         DEFAULT_CONFIG.chunkSizeMb),
      includeHashes:       get("includeHashes",       DEFAULT_CONFIG.includeHashes),
      includeLineCounts:   get("includeLineCounts",   DEFAULT_CONFIG.includeLineCounts),
      includeWordCounts:   get("includeWordCounts",   DEFAULT_CONFIG.includeWordCounts),
      incremental:         get("incremental",         DEFAULT_CONFIG.incremental),
      extractSymbols:      get("extractSymbols",      DEFAULT_CONFIG.extractSymbols),
      analyzeDependencies: get("analyzeDependencies", DEFAULT_CONFIG.analyzeDependencies),
      writeManifest:       get("writeManifest",       DEFAULT_CONFIG.writeManifest),
      writeSummary:        get("writeSummary",        DEFAULT_CONFIG.writeSummary),
      writeSearchIndex:    get("writeSearchIndex",    DEFAULT_CONFIG.writeSearchIndex),
    };
  }
}