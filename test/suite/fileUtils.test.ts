import { strict as assert } from "assert";
import * as os from "os";
import * as path from "path";
import { promises as fs } from "fs";
import {
  detectLanguage,
  formatBytes,
  formatDuration,
  pickFence,
  isBinaryFile,
  countLinesAndWords,
} from "../../src/utils/FileUtils";

describe("FileUtils", () => {
  it("detects languages by extension and filename", () => {
    assert.equal(detectLanguage("a/b/index.ts"), "typescript");
    assert.equal(detectLanguage("a/b/script.PY"), "python");
    assert.equal(detectLanguage("Dockerfile"), "dockerfile");
    assert.equal(detectLanguage("Makefile"), "makefile");
    assert.equal(detectLanguage("unknown.xyz"), "text");
  });

  it("formats bytes and durations", () => {
    assert.equal(formatBytes(0), "0 B");
    assert.equal(formatBytes(1024), "1.00 KB");
    assert.equal(formatDuration(500), "500 ms");
    assert.ok(formatDuration(2500).endsWith("s"));
  });

  it("escapes fenced code blocks containing backticks", () => {
    assert.equal(pickFence("no backticks"), "```");
    assert.equal(pickFence("look ```nested```"), "````");
  });

  it("detects binary vs text files", async () => {
    const dir = await fs.mkdtemp(path.join(os.tmpdir(), "ptm-"));
    const txt = path.join(dir, "a.txt");
    const bin = path.join(dir, "a.bin");
    await fs.writeFile(txt, "hello world\nthis is text\n");
    await fs.writeFile(bin, Buffer.from([0, 1, 2, 3, 0, 0, 0, 255]));
    assert.equal(await isBinaryFile(txt), false);
    assert.equal(await isBinaryFile(bin), true);
  });

  it("counts lines and words via stream", async () => {
    const dir = await fs.mkdtemp(path.join(os.tmpdir(), "ptm-"));
    const f = path.join(dir, "x.txt");
    await fs.writeFile(f, "alpha beta\ngamma\n");
    const { lines, words } = await countLinesAndWords(f);
    assert.equal(words, 3);
    assert.ok(lines >= 2);
  });
});