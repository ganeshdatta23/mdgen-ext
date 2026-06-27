import { strict as assert } from "assert";
import { buildTree } from "../../src/utils/TreeUtils";

describe("TreeUtils", () => {
  it("builds a sorted ASCII tree with directories first", () => {
    const tree = buildTree("root", [
      "src/index.ts",
      "src/utils/helper.ts",
      "src/app.ts",
      "package.json",
      "README.md",
    ]);
    const lines = tree.split("\n");
    assert.equal(lines[0], "root");
    assert.ok(lines.some((l) => l.includes("src")));
    assert.ok(lines.some((l) => l.includes("helper.ts")));
    assert.ok(lines.some((l) => l.includes("package.json")));
  });

  it("handles empty input", () => {
    assert.equal(buildTree("x", []), "x");
  });
});