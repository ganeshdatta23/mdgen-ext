/**
 * Lightweight regex-based symbol extractor. Not a parser — best-effort hints
 * for navigation/LLM context. Operates on already-loaded text content.
 */

interface RuleSet { language: RegExp; rules: { kind: string; re: RegExp }[]; }

const RULES: RuleSet[] = [
  {
    language: /^(typescript|javascript|tsx|jsx)$/,
    rules: [
      { kind: "class",     re: /^\s*(?:export\s+(?:default\s+)?)?(?:abstract\s+)?class\s+([A-Za-z_$][\w$]*)/gm },
      { kind: "interface", re: /^\s*(?:export\s+)?interface\s+([A-Za-z_$][\w$]*)/gm },
      { kind: "type",      re: /^\s*(?:export\s+)?type\s+([A-Za-z_$][\w$]*)/gm },
      { kind: "enum",      re: /^\s*(?:export\s+)?enum\s+([A-Za-z_$][\w$]*)/gm },
      { kind: "function",  re: /^\s*(?:export\s+(?:default\s+)?)?(?:async\s+)?function\s*\*?\s*([A-Za-z_$][\w$]*)/gm },
      { kind: "const",     re: /^\s*(?:export\s+)?const\s+([A-Za-z_$][\w$]*)\s*=\s*(?:async\s*)?(?:\([^)]*\)|[A-Za-z_$][\w$]*)\s*=>/gm },
    ],
  },
  {
    language: /^python$/,
    rules: [
      { kind: "class",    re: /^\s*class\s+([A-Za-z_][\w]*)/gm },
      { kind: "function", re: /^\s*(?:async\s+)?def\s+([A-Za-z_][\w]*)/gm },
    ],
  },
  {
    language: /^(java|kotlin)$/,
    rules: [
      { kind: "class",     re: /^\s*(?:public|private|protected|internal|abstract|final|sealed|open)?\s*class\s+([A-Za-z_][\w]*)/gm },
      { kind: "interface", re: /^\s*(?:public|private)?\s*interface\s+([A-Za-z_][\w]*)/gm },
      { kind: "function",  re: /^\s*(?:public|private|protected|internal|static|final|override|fun)\s+(?:\S+\s+)?([A-Za-z_][\w]*)\s*\(/gm },
    ],
  },
  {
    language: /^go$/,
    rules: [
      { kind: "function", re: /^\s*func\s+(?:\([^)]*\)\s*)?([A-Za-z_][\w]*)/gm },
      { kind: "type",     re: /^\s*type\s+([A-Za-z_][\w]*)\s+(?:struct|interface)/gm },
    ],
  },
  {
    language: /^rust$/,
    rules: [
      { kind: "function", re: /^\s*(?:pub(?:\([^)]*\))?\s+)?(?:async\s+)?fn\s+([A-Za-z_][\w]*)/gm },
      { kind: "struct",   re: /^\s*(?:pub(?:\([^)]*\))?\s+)?struct\s+([A-Za-z_][\w]*)/gm },
      { kind: "enum",     re: /^\s*(?:pub(?:\([^)]*\))?\s+)?enum\s+([A-Za-z_][\w]*)/gm },
      { kind: "trait",    re: /^\s*(?:pub(?:\([^)]*\))?\s+)?trait\s+([A-Za-z_][\w]*)/gm },
    ],
  },
  {
    language: /^csharp$/,
    rules: [
      { kind: "class",     re: /^\s*(?:public|private|protected|internal|abstract|sealed|static)?\s*class\s+([A-Za-z_][\w]*)/gm },
      { kind: "interface", re: /^\s*(?:public|internal)?\s*interface\s+([A-Za-z_][\w]*)/gm },
    ],
  },
  {
    language: /^(c|cpp)$/,
    rules: [
      { kind: "function", re: /^[A-Za-z_][\w\s\*<>:,&]*\s+([A-Za-z_][\w]*)\s*\([^;{}]*\)\s*\{/gm },
      { kind: "struct",   re: /^\s*(?:typedef\s+)?struct\s+([A-Za-z_][\w]*)/gm },
      { kind: "class",    re: /^\s*class\s+([A-Za-z_][\w]*)/gm },
    ],
  },
];

export class SymbolExtractor {
  static extract(language: string, content: string): string[] {
    const set = RULES.find((r) => r.language.test(language));
    if (!set) return [];
    const out: string[] = [];
    const seen = new Set<string>();
    for (const rule of set.rules) {
      rule.re.lastIndex = 0;
      let m: RegExpExecArray | null;
      while ((m = rule.re.exec(content)) !== null) {
        const key = `${rule.kind}:${m[1]}`;
        if (seen.has(key)) continue;
        seen.add(key);
        out.push(`${rule.kind} ${m[1]}`);
        if (out.length >= 200) return out;
      }
    }
    return out;
  }
}