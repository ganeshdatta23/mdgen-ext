import { strict as assert } from "assert";
import * as os from "os";
import * as path from "path";
import { promises as fs } from "fs";
import { FileScanner } from "../../src/services/FileScanner";
import { MarkdownGenerator } from "../../src/services/MarkdownGenerator";
import { ManifestService } from "../../src/services/ManifestService";
import { buildTree } from "../../src/utils/TreeUtils";
import { DEFAULT_CONFIG } from "../../src/types/Defaults";
import type { FileEntry } from "../../src/types/Configuration";

describe("Integration", () => {
  it("scans a synthetic project and writes a markdown bundle", async () => {
    const src = await fs.mkdtemp(path.join(os.tmpdir(), "ptm-src-"));
    const out = await fs.mkdtemp(path.join(os.tmpdir(), "ptm-out-"));

    await fs.mkdir(path.join(src, "src/utils"), { recursive: true });
    await fs.mkdir(path.join(src, "node_modules/foo"), { recursive: true });
    await fs.writeFile(path.join(src, "src/index.ts"), "export const x = 1;\n");
    await fs.writeFile(path.join(src, "src/utils/helper.ts"), "export function help(): number { return 42; }\n");
    await fs.writeFile(path.join(src, "package.json"), JSON.stringify({ name: "demo", dependencies: { left: "1.0.0" } }, null, 2));
    await fs.writeFile(path.join(src, "README.md"), "# Demo\n");
    await fs.writeFile(path.join(src, "node_modules/foo/should-be-ignored.js"), "x");
    await fs.writeFile(path.join(src, "image.png"), Buffer.from([0, 1, 2, 3]));

    const entries: FileEntry[] = [];
    const scanner = new FileScanner(src, DEFAULT_CONFIG);
    let dirs = 0;
    let skipped = 0;
    await scanner.scan({
      onFile: (f) => { entries.push(f); },
      onDir: () => { dirs++; },
      onSkip: () => { skipped++; },
    });
    assert.ok(entries.length >= 3, `expected files but got ${entries.length}`);
    assert.ok(!entries.some((e) => e.relPath.includes("node_modules")), "node_modules should be ignored");
    assert.ok(!entries.some((e) => e.relPath === "image.png"), "png should be ignored");

    const tree = buildTree("demo", entries.map((e) => e.relPath));
    const gen = new MarkdownGenerator({
      projectName: "demo",
      sourceDir: src,
      outputDir: out,
      config: DEFAULT_CONFIG,
      treeText: tree,
    });
    await gen.begin();
    for (const e of entries) await gen.addFile(e);
    const result = await gen.finish({ totalDirs: dirs, skippedFiles: skipped, binaryFiles: 0 });

    assert.equal(result.chunks.length, 1);
    const md = await fs.readFile(result.chunks[0], "utf8");
    assert.ok(md.includes("# demo"));
    assert.ok(md.includes("Directory Structure"));
    assert.ok(md.includes("src/index.ts"));
    assert.ok(md.includes("Statistics"));

    const manifest = await ManifestService.writeManifest(out, "demo", result.processed);
    const m = JSON.parse(await fs.readFile(manifest, "utf8"));
    assert.equal(m.project, "demo");
    assert.ok(Array.isArray(m.files));
    assert.ok(m.files.length >= 3);
  });

  it("chunks output when chunkSizeMb is small", async () => {
    const src = await fs.mkdtemp(path.join(os.tmpdir(), "ptm-src-"));
    const out = await fs.mkdtemp(path.join(os.tmpdir(), "ptm-out-"));
    const big = "x".repeat(60 * 1024); // 60 KB per file
    for (let i = 0; i < 5; i++) {
      await fs.writeFile(path.join(src, `file${i}.txt`), big);
    }

    const scanner = new FileScanner(src, { ...DEFAULT_CONFIG, chunkSizeMb: 0.1 /* ~100 KB */ });
    const entries: FileEntry[] = [];
    await scanner.scan({ onFile: (f) => { entries.push(f); } });

    const gen = new MarkdownGenerator({
      projectName: "chunked",
      sourceDir: src,
      outputDir: out,
      config: { ...DEFAULT_CONFIG, chunkSizeMb: 0.1 },
    });
    await gen.begin();
    for (const e of entries) await gen.addFile(e);
    const result = await gen.finish({ totalDirs: 1, skippedFiles: 0, binaryFiles: 0 });
    assert.ok(result.chunks.length >= 2, `expected multiple chunks, got ${result.chunks.length}`);
    for (const c of result.chunks) assert.ok(c.endsWith(".md"));
  });
});