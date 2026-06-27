import { readFile } from "fs/promises";
import * as path from "path";
import picomatch from "picomatch";

/**
 * Built-in ignore patterns. These always apply unless the user explicitly
 * overrides via a re-include pattern (prefix with "!").
 */
export const BUILTIN_IGNORE: string[] = [
  ".git/**", ".git",
  ".github/**", ".github",
  ".vscode/**", ".vscode",
  ".idea/**", ".idea",
  "node_modules/**", "node_modules",
  "bower_components/**",
  "vendor/**",
  "dist/**", "dist",
  "build/**", "build",
  "coverage/**", "coverage",
  ".next/**", ".nuxt/**", ".cache/**", ".tmp/**", ".turbo/**", ".parcel-cache/**",
  "target/**", "bin/**", "obj/**", "out/**", "out-test/**",
  "logs/**", "*.log",
  "*.lock", "package-lock.json", "yarn.lock", "pnpm-lock.yaml", "bun.lock",
  "*.png", "*.jpg", "*.jpeg", "*.gif", "*.webp", "*.bmp", "*.tiff", "*.ico", "*.svg",
  "*.pdf", "*.zip", "*.7z", "*.rar", "*.tar", "*.tar.gz", "*.tgz", "*.gz",
  "*.mp4", "*.mp3", "*.wav", "*.flac", "*.mov", "*.avi", "*.webm",
  "*.exe", "*.dll", "*.so", "*.dylib", "*.class", "*.jar", "*.war",
  "*.pyc", "*.pyo", "*.o", "*.a", "*.obj", "*.wasm",
  "*.min.js", "*.min.css",
  "*.woff", "*.woff2", "*.ttf", "*.otf", "*.eot",
];

interface RuleSet {
  /** Directory (relative to scanRoot, posix) where this set lives. "" = root. */
  base: string;
  positive: picomatch.Matcher[];
  negative: picomatch.Matcher[];
}

const MATCH_OPTS: picomatch.PicomatchOptions = { dot: true, nocase: process.platform === "win32" };

function compile(patterns: string[]): { positive: picomatch.Matcher[]; negative: picomatch.Matcher[] } {
  const positive: picomatch.Matcher[] = [];
  const negative: picomatch.Matcher[] = [];
  for (const raw of patterns) {
    const p = raw.trim();
    if (!p || p.startsWith("#")) continue;
    if (p.startsWith("!")) {
      negative.push(picomatch(p.slice(1), MATCH_OPTS));
    } else {
      positive.push(picomatch(p, MATCH_OPTS));
      // Patterns without a slash should match at any depth (gitignore semantics).
      if (!p.includes("/")) {
        positive.push(picomatch(`**/${p}`, MATCH_OPTS));
      }
      // Bare directory names should also match contents at any depth.
      if (!p.includes("/") && !p.includes("*")) {
        positive.push(picomatch(`**/${p}/**`, MATCH_OPTS));
        positive.push(picomatch(`${p}/**`, MATCH_OPTS));
      } else if (p.endsWith("/")) {
        positive.push(picomatch(`${p}**`, MATCH_OPTS));
      }
    }
  }
  return { positive, negative };
}

export class IgnoreService {
  private readonly sets: RuleSet[] = [];

  constructor(builtin: string[], userPatterns: string[]) {
    const merged = [...builtin, ...userPatterns];
    const compiled = compile(merged);
    this.sets.push({ base: "", ...compiled });
  }

  /**
   * Load a .gitignore file rooted at `dirRelPath` (posix, relative to scan root).
   */
  async loadGitignore(absDir: string, dirRelPath: string): Promise<void> {
    try {
      const raw = await readFile(path.join(absDir, ".gitignore"), "utf8");
      const lines = raw.split(/\r?\n/);
      const compiled = compile(lines);
      if (compiled.positive.length || compiled.negative.length) {
        this.sets.push({ base: dirRelPath, ...compiled });
      }
    } catch {
      /* no .gitignore */
    }
  }

  /**
   * Decide whether to skip a given path.
   * `relPath` is posix and relative to scan root. `isDir` true for directories
   * so we can match patterns like "dist/" appropriately.
   */
  isIgnored(relPath: string, isDir: boolean): boolean {
    let ignored = false;
    for (const set of this.sets) {
      const candidate = relativeTo(relPath, set.base);
      if (candidate === null) continue;
      const variants = isDir ? [candidate, `${candidate}/`] : [candidate];
      for (const v of variants) {
        if (set.positive.some((m) => m(v))) ignored = true;
      }
      for (const v of variants) {
        if (set.negative.some((m) => m(v))) ignored = false;
      }
    }
    return ignored;
  }
}

function relativeTo(relPath: string, base: string): string | null {
  if (!base) return relPath;
  if (relPath === base) return ".";
  if (relPath.startsWith(`${base}/`)) return relPath.slice(base.length + 1);
  return null;
}