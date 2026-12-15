import assert from "node:assert/strict";
import { execFileSync, spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";

const CLI = fileURLToPath(new URL("../scripts/0th.mjs", import.meta.url));
const TOKEN = ["ghp", "_", "AbCdEfGhIjKlMnOpQrStUvWx"].join("");
const HOME = ["/Us", "ers/realperson/code/app"].join("");

function repo(t) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "0th scan-"));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const git = (...args) => execFileSync("git", args, { cwd: root, encoding: "utf8", stdio: "pipe" });
  git("init", "-q");
  git("config", "user.name", "test");
  git("config", "user.email", "test@example.com");
  const write = (name, text) => {
    fs.mkdirSync(path.dirname(path.join(root, name)), { recursive: true });
    fs.writeFileSync(path.join(root, name), text);
  };
  const scan = (...args) => spawnSync(process.execPath, [CLI, "scan", ...args], { cwd: root, encoding: "utf8" });
  return { root, git, write, scan };
}

test("staged secrets fail with a location and never print the value", (t) => {
  const { git, write, scan } = repo(t);
  write("src/a b.js", `ok\nconst token = "${TOKEN}";\n`);
  git("add", ".");
  const result = scan();
  assert.equal(result.status, 1);
  assert.match(result.stdout, /src\/a b\.js:2 {2}GitHub token/);
  assert.ok(!`${result.stdout}${result.stderr}`.includes(TOKEN));
});

test("only added lines count for staged scans; --all covers existing ones", (t) => {
  const { git, write, scan } = repo(t);
  write("old.txt", `${TOKEN}\n`);
  git("add", ".");
  git("commit", "-qm", "old");
  write("old.txt", `${TOKEN}\nclean line\n`);
  git("add", ".");
  assert.equal(scan().status, 0);
  assert.equal(scan("--all").status, 1);
});

test("an added line that looks like a diff header is still scanned", (t) => {
  const { git, write, scan } = repo(t);
  write("x.txt", `++ b/${TOKEN}\n@@ -1 +1 @@\n${TOKEN}\n`);
  git("add", ".");
  assert.match(scan().stdout, /x\.txt:1 .*\nx\.txt:3 /);
});

test("the staged copy is scanned, not the working file", (t) => {
  const { git, write, scan } = repo(t);
  write("x.txt", `${TOKEN}\n`);
  git("add", ".");
  write("x.txt", "cleaned\n");
  assert.equal(scan().status, 1);
});

test("home paths and env files are reported; placeholders and templates are not", (t) => {
  const { git, write, scan } = repo(t);
  write("notes.md", `see ${HOME}\nsee /Users/you/code/app\n`);
  write(".env.local", "PORT=3000\n");
  write(".env.example", "PORT=3000\n");
  git("add", ".");
  const { stdout } = scan();
  assert.match(stdout, /notes\.md:1 {2}local home path/);
  assert.doesNotMatch(stdout, /notes\.md:2|\.env\.example/);
  assert.match(stdout, /\.env\.local {2}environment file/);
});

test("an allow marker accepts one line", (t) => {
  const { git, write, scan } = repo(t);
  write("x.txt", `${TOKEN} 0th:allow\n`);
  git("add", ".");
  assert.equal(scan().status, 0);
});

test("the installed hook blocks a leaking commit and allows a clean one", (t) => {
  const { git, write, scan } = repo(t);
  assert.equal(scan("--install-hook").status, 0);
  assert.equal(scan("--install-hook").status, 0);
  write("x.txt", `${TOKEN}\n`);
  git("add", ".");
  assert.throws(() => git("commit", "-qm", "leak"));
  write("x.txt", "clean\n");
  git("add", ".");
  git("commit", "-qm", "clean");
});

test("hook install leaves an existing hook alone", (t) => {
  const { root, scan } = repo(t);
  const hook = path.join(root, ".git", "hooks", "pre-commit");
  fs.mkdirSync(path.dirname(hook), { recursive: true });
  fs.writeFileSync(hook, "#!/bin/sh\necho mine\n");
  const result = scan("--install-hook");
  assert.equal(result.status, 1);
  assert.match(result.stderr, /already exists/);
  assert.match(fs.readFileSync(hook, "utf8"), /echo mine/);
});

test("test files may hold fake passwords but not real token formats", (t) => {
  const { git, write, scan } = repo(t);
  const fake = ["const pass", 'word = "correcthorse";\n'].join("");
  write("src/login.test.js", fake);
  write("src/login.js", fake);
  write("tests/api.js", `"${TOKEN}"\n`);
  git("add", ".");
  const { stdout } = scan();
  assert.doesNotMatch(stdout, /login\.test\.js/);
  assert.match(stdout, /src\/login\.js:1 {2}hard-coded credential/);
  assert.match(stdout, /tests\/api\.js:1 {2}GitHub token/);
});
