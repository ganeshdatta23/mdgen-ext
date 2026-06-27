import { readFile, writeFile } from "fs/promises";
import * as path from "path";

export interface CacheEntry {
  mtimeMs: number;
  size: number;
  sha256?: string;
}

export class IncrementalCache {
  private data: Record<string, CacheEntry> = {};
  private readonly file: string;

  constructor(outputDir: string, projectName: string) {
    this.file = path.join(outputDir, `.${projectName}.ptm-cache.json`);
  }

  async load(): Promise<void> {
    try {
      const raw = await readFile(this.file, "utf8");
      this.data = JSON.parse(raw) as Record<string, CacheEntry>;
    } catch {
      this.data = {};
    }
  }

  get(relPath: string): CacheEntry | undefined {
    return this.data[relPath];
  }

  set(relPath: string, entry: CacheEntry): void {
    this.data[relPath] = entry;
  }

  async save(): Promise<void> {
    await writeFile(this.file, JSON.stringify(this.data, null, 2), "utf8");
  }
}