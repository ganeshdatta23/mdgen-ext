/**
 * Builds an ASCII tree from a flat list of forward-slash relative paths.
 * Paths are sorted directories-first, then alphabetically.
 */

interface Node {
  name: string;
  children: Map<string, Node>;
  isFile: boolean;
}

function makeNode(name: string, isFile = false): Node {
  return { name, children: new Map(), isFile };
}

function insert(root: Node, parts: string[]): void {
  let cur = root;
  for (let i = 0; i < parts.length; i++) {
    const part = parts[i];
    const isFile = i === parts.length - 1;
    let child = cur.children.get(part);
    if (!child) {
      child = makeNode(part, isFile);
      cur.children.set(part, child);
    } else if (isFile) {
      child.isFile = true;
    }
    cur = child;
  }
}

function render(node: Node, prefix: string, lines: string[]): void {
  const children = [...node.children.values()].sort((a, b) => {
    if (a.children.size && !b.children.size) return -1;
    if (!a.children.size && b.children.size) return 1;
    return a.name.localeCompare(b.name);
  });
  children.forEach((child, idx) => {
    const last = idx === children.length - 1;
    lines.push(`${prefix}${last ? "└── " : "├── "}${child.name}`);
    if (child.children.size) {
      render(child, `${prefix}${last ? "    " : "│   "}`, lines);
    }
  });
}

export function buildTree(rootName: string, paths: string[]): string {
  const root = makeNode(rootName);
  for (const p of paths) {
    const parts = p.split("/").filter(Boolean);
    if (parts.length) insert(root, parts);
  }
  const lines: string[] = [rootName];
  render(root, "", lines);
  return lines.join("\n");
}