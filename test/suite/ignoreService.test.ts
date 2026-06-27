import { strict as assert } from "assert";
import { BUILTIN_IGNORE, IgnoreService } from "../../src/services/IgnoreService";

describe("IgnoreService", () => {
  it("ignores built-in noise paths", () => {
    const i = new IgnoreService(BUILTIN_IGNORE, []);
    assert.equal(i.isIgnored("node_modules", true), true);
    assert.equal(i.isIgnored("node_modules/foo/bar.js", false), true);
    assert.equal(i.isIgnored(".git/config", false), true);
    assert.equal(i.isIgnored("dist/index.js", false), true);
    assert.equal(i.isIgnored("logo.png", false), true);
    assert.equal(i.isIgnored("src/index.ts", false), false);
  });

  it("honors user-supplied glob patterns", () => {
    const i = new IgnoreService(BUILTIN_IGNORE, ["*.snap", "fixtures/**"]);
    assert.equal(i.isIgnored("a/b/c.snap", false), true);
    assert.equal(i.isIgnored("fixtures/data.json", false), true);
  });

  it("supports negation re-includes", () => {
    const i = new IgnoreService(["*.log", "!important.log"], []);
    assert.equal(i.isIgnored("debug.log", false), true);
    assert.equal(i.isIgnored("important.log", false), false);
  });
});