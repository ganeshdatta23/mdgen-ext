import { createReadStream } from "fs";
import { open, stat } from "fs/promises";
import { createHash } from "crypto";
import * as path from "path";

/** Map extension / filename -> markdown fence language id. */
const LANGUAGE_MAP: Record<string, string> = {
  ts: "typescript", tsx: "tsx", mts: "typescript", cts: "typescript",
  js: "javascript", jsx: "jsx", mjs: "javascript", cjs: "javascript",
  json: "json", json5: "json5",
  yaml: "yaml", yml: "yaml",
  xml: "xml", html: "html", htm: "html", svg: "xml",
  css: "css", scss: "scss", sass: "sass", less: "less",
  py: "python", pyi: "python",
  java: "java", kt: "kotlin", kts: "kotlin",
  go: "go", rs: "rust",
  php: "php",
  cs: "csharp", fs: "fsharp",
  cpp: "cpp", cc: "cpp", cxx: "cpp", hpp: "cpp", hh: "cpp", hxx: "cpp",
  c: "c", h: "c",
  swift: "swift", dart: "dart", m: "objective-c", mm: "objective-cpp",
  sql: "sql",
  sh: "bash", bash: "bash", zsh: "bash", fish: "fish",
  bat: "batch", cmd: "batch", ps1: "powershell",
  toml: "toml", ini: "ini", cfg: "ini", conf: "ini",
  md: "markdown", markdown: "markdown", mdx: "mdx",
  txt: "text", env: "ini",
  rb: "ruby", lua: "lua", r: "r", scala: "scala",
  vue: "vue", svelte: "svelte", astro: "astro",
  graphql: "graphql", gql: "graphql", proto: "protobuf",
  tf: "hcl", hcl: "hcl",
  groovy: "groovy", gradle: "groovy",
  pl: "perl", pm: "perl",
};

const FILENAME_MAP: Record<string, string> = {
  "dockerfile": "dockerfile",
  "containerfile": "dockerfile",
  "makefile": "makefile",
  "gnumakefile": "makefile",
  "rakefile": "ruby",
  "gemfile": "ruby",
  "procfile": "text",
  ".gitignore": "gitignore",
  ".dockerignore": "gitignore",
  ".npmignore": "gitignore",
  ".env": "ini",
  ".editorconfig": "ini",
  "cmakelists.txt": "cmake",
};

export function detectLanguage(absPath: string): string {
  const base = path.basename(absPath).toLowerCase();
  if (FILENAME_MAP[base]) return FILENAME_MAP[base];
  const lastDot = base.lastIndexOf(".");
  if (lastDot <= 0) return "text";
  const ext = base.slice(lastDot + 1);
  return LANGUAGE_MAP[ext] ?? "text";
}

export function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes < 0) return "0 B";
  const units = ["B", "KB", "MB", "GB", "TB"];
  let i = 0;
  let v = bytes;
  while (v >= 1024 && i < units.length - 1) {
    v /= 1024;
    i++;
  }
  return `${v.toFixed(i === 0 ? 0 : 2)} ${units[i]}`;
}

export function formatDuration(ms: number): string {
  if (ms < 1000) return `${ms.toFixed(0)} ms`;
  const s = ms / 1000;
  if (s < 60) return `${s.toFixed(2)} s`;
  const m = Math.floor(s / 60);
  const r = s - m * 60;
  return `${m}m ${r.toFixed(1)}s`;
}

/**
 * Pick a fence length that doesn't collide with any backtick run inside `content`.
 * Markdown allows fences of arbitrary length >= 3.
 */
export function pickFence(content: string): string {
  let longest = 0;
  const re = /`+/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(content)) !== null) {
    if (m[0].length > longest) longest = m[0].length;
  }
  return "`".repeat(Math.max(3, longest + 1));
}

/**
 * Cheap binary sniff: read first 8 KiB and look for NUL bytes or a high ratio
 * of non-printable bytes. Avoids loading large files.
 */
export async function isBinaryFile(absPath: string): Promise<boolean> {
  let fh: Awaited<ReturnType<typeof open>> | undefined;
  try {
    fh = await open(absPath, "r");
    const buf = Buffer.alloc(8192);
    const { bytesRead } = await fh.read(buf, 0, 8192, 0);
    if (bytesRead === 0) return false;
    let nonPrintable = 0;
    for (let i = 0; i < bytesRead; i++) {
      const b = buf[i];
      if (b === 0) return true;
      // tab, lf, cr, plus printable ASCII through 126, plus high bytes (UTF-8)
      if (b === 9 || b === 10 || b === 13) continue;
      if (b < 32) nonPrintable++;
      else if (b === 127) nonPrintable++;
    }
    return nonPrintable / bytesRead > 0.3;
  } catch {
    return false;
  } finally {
    await fh?.close();
  }
}

export async function safeStat(p: string): Promise<{ size: number; mtimeMs: number } | undefined> {
  try {
    const s = await stat(p);
    return { size: s.size, mtimeMs: s.mtimeMs };
  } catch {
    return undefined;
  }
}

export function hashStream(absPath: string): Promise<string> {
  return new Promise((resolve, reject) => {
    const h = createHash("sha256");
    const s = createReadStream(absPath);
    s.on("data", (c) => h.update(c));
    s.on("end", () => resolve(h.digest("hex")));
    s.on("error", reject);
  });
}

/**
 * Count lines and words in a file via streaming, never loading the full file.
 */
export function countLinesAndWords(absPath: string): Promise<{ lines: number; words: number }> {
  return new Promise((resolve, reject) => {
    let lines = 0;
    let words = 0;
    let inWord = false;
    const s = createReadStream(absPath, { encoding: "utf8" });
    s.on("data", (chunk) => {
      const str = chunk as string;
      for (let i = 0; i < str.length; i++) {
        const ch = str.charCodeAt(i);
        if (ch === 10) {
          lines++;
          if (inWord) { words++; inWord = false; }
        } else if (ch === 32 || ch === 9 || ch === 13) {
          if (inWord) { words++; inWord = false; }
        } else {
          inWord = true;
        }
      }
    });
    s.on("end", () => {
      if (inWord) words++;
      resolve({ lines: lines + 1, words });
    });
    s.on("error", reject);
  });
}

export function toPosix(p: string): string {
  return p.split(path.sep).join("/");
}