import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";

const ROOT = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const read = (file) => fs.readFileSync(path.join(ROOT, file), "utf8");

test("plugin manifests agree on the version and skills folder", () => {
  const claude = JSON.parse(read(".claude-plugin/plugin.json"));
  const codex = JSON.parse(read(".codex-plugin/plugin.json"));
  assert.equal(claude.version, codex.version);
  assert.equal(codex.skills, "./skills/");
  // Codex refuses to install when its manifest name differs from the marketplace entry.
  const marketplace = JSON.parse(read(".claude-plugin/marketplace.json"));
  assert.deepEqual(marketplace.plugins.map((plugin) => plugin.name), [codex.name]);
});

test("every skill is named after its folder and its links resolve", () => {
  const entries = fs.readdirSync(path.join(ROOT, "skills"), { withFileTypes: true });
  for (const { name } of entries.filter((entry) => entry.isDirectory())) {
    const text = read(`skills/${name}/SKILL.md`);
    assert.match(text, new RegExp(`^---\\nname: ${name}\\ndescription: ".+"\\n---\\n`));
    for (const [, target] of text.matchAll(/\]\((?!https?:)([^)]+)\)/g)) {
      assert.ok(fs.existsSync(path.join(ROOT, "skills", name, target)), `${name}: ${target}`);
    }
  }
});

test("link creates the runtime path that projects look up, and can repoint it", (t) => {
  const home = fs.mkdtempSync(path.join(os.tmpdir(), "0th-link-"));
  t.after(() => fs.rmSync(home, { recursive: true, force: true }));
  const env = { PATH: process.env.PATH, HOME: home };
  for (let run = 0; run < 2; run += 1) {
    execFileSync(process.execPath, [path.join(ROOT, "scripts", "0th.mjs"), "link"], { env });
  }
  const linked = path.join(home, ".0th", "skills", "runtime", "current", "scripts", "0th.mjs");
  assert.match(execFileSync(process.execPath, [linked, "--help"], { env, encoding: "utf8" }), /secrets </);
});
