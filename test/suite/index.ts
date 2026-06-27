import * as path from "path";
import Mocha from "mocha";
import { promises as fs } from "fs";

export async function run(): Promise<void> {
  const mocha = new Mocha({ ui: "bdd", color: true, timeout: 60_000 });
  const here = __dirname;
  const files = (await fs.readdir(here)).filter((f) => f.endsWith(".test.js"));
  for (const f of files) mocha.addFile(path.join(here, f));
  await new Promise<void>((resolve, reject) => {
    mocha.run((failures) => (failures > 0 ? reject(new Error(`${failures} test(s) failed`)) : resolve()));
  });
}