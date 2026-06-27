import { readFile } from "fs/promises";
import * as path from "path";

export interface DependencySummary {
  manifest: string;
  ecosystem: string;
  dependencies: Record<string, string>;
  devDependencies?: Record<string, string>;
}

const MANIFESTS: Array<{ file: string; parse: (raw: string, p: string) => DependencySummary | null }> = [
  {
    file: "package.json",
    parse: (raw, p) => {
      try {
        const json = JSON.parse(raw);
        return {
          manifest: p,
          ecosystem: "npm",
          dependencies: json.dependencies ?? {},
          devDependencies: json.devDependencies ?? {},
        };
      } catch { return null; }
    },
  },
  {
    file: "requirements.txt",
    parse: (raw, p) => {
      const deps: Record<string, string> = {};
      for (const line of raw.split(/\r?\n/)) {
        const t = line.trim();
        if (!t || t.startsWith("#")) continue;
        const m = t.match(/^([A-Za-z0-9_.\-]+)\s*([<>=!~].*)?$/);
        if (m) deps[m[1]] = (m[2] ?? "*").trim();
      }
      return { manifest: p, ecosystem: "pip", dependencies: deps };
    },
  },
  {
    file: "Cargo.toml",
    parse: (raw, p) => {
      const deps: Record<string, string> = {};
      const section = raw.split(/^\s*\[/m).find((s) => s.startsWith("dependencies]"));
      if (section) {
        for (const line of section.split(/\r?\n/).slice(1)) {
          const m = line.match(/^([A-Za-z0-9_\-]+)\s*=\s*"([^"]+)"/);
          if (m) deps[m[1]] = m[2];
        }
      }
      return { manifest: p, ecosystem: "cargo", dependencies: deps };
    },
  },
  {
    file: "go.mod",
    parse: (raw, p) => {
      const deps: Record<string, string> = {};
      const re = /^\s*([\w./\-]+)\s+(v[\w.\-+]+)/gm;
      let m: RegExpExecArray | null;
      while ((m = re.exec(raw)) !== null) deps[m[1]] = m[2];
      return { manifest: p, ecosystem: "go", dependencies: deps };
    },
  },
  {
    file: "pom.xml",
    parse: (raw, p) => {
      const deps: Record<string, string> = {};
      const re = /<dependency>[\s\S]*?<groupId>([^<]+)<\/groupId>[\s\S]*?<artifactId>([^<]+)<\/artifactId>(?:[\s\S]*?<version>([^<]+)<\/version>)?[\s\S]*?<\/dependency>/g;
      let m: RegExpExecArray | null;
      while ((m = re.exec(raw)) !== null) {
        deps[`${m[1]}:${m[2]}`] = m[3] ?? "*";
      }
      return { manifest: p, ecosystem: "maven", dependencies: deps };
    },
  },
  {
    file: "Gemfile",
    parse: (raw, p) => {
      const deps: Record<string, string> = {};
      const re = /^\s*gem\s+["']([^"']+)["'](?:\s*,\s*["']([^"']+)["'])?/gm;
      let m: RegExpExecArray | null;
      while ((m = re.exec(raw)) !== null) deps[m[1]] = m[2] ?? "*";
      return { manifest: p, ecosystem: "rubygems", dependencies: deps };
    },
  },
];

export class DependencyAnalyzer {
  static async analyze(rootDir: string): Promise<DependencySummary[]> {
    const results: DependencySummary[] = [];
    for (const m of MANIFESTS) {
      const abs = path.join(rootDir, m.file);
      try {
        const raw = await readFile(abs, "utf8");
        const parsed = m.parse(raw, m.file);
        if (parsed) results.push(parsed);
      } catch {
        /* not present */
      }
    }
    return results;
  }
}