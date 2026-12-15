import fs from "node:fs";
import path from "node:path";
import process from "node:process";
import { execFileSync } from "node:child_process";
import { CONTEXT_LABELS, findSecret } from "./lib/redaction.mjs";

const ALLOW_MARKER = "0th:allow";
const HOOK_MARKER = "# installed by 0th scan";

const HOME_PATH = /(?<![A-Za-z0-9])(?:\/(?:Users|home)\/([A-Za-z0-9._-]+)\/|[A-Za-z]:\\Users\\([A-Za-z0-9._-]+)\\)/g;
const GENERIC_USERS = new Set([
  "alice", "bob", "example", "me", "name", "node", "runner", "shared", "ubuntu", "user", "username", "you"
]);

const ENV_FILE = /^\.env(?:\..+)?$/;
const ENV_TEMPLATE = /\.(?:1password|dist|example|sample|template|test)$/;
const TEST_FILE = /(?:^|\/)(?:tests?|__tests__|fixtures|mocks)\/|[._-](?:test|spec)\.[^/]+$|Tests?\.[^/]+$/;
const LITERAL_VALUE_FILE = /(?:^\.env(?:\..+)?|\.(?:env|ya?ml|toml|ini|cfg|conf|properties|tfvars))$/i;

function git(args, cwd) {
  return execFileSync("git", ["-c", "core.quotepath=off", ...args], {
    cwd,
    encoding: "utf8",
    maxBuffer: 1024 * 1024 * 1024,
    stdio: ["ignore", "pipe", "pipe"]
  });
}

export function scanLine(file, text) {
  if (text.includes(ALLOW_MARKER)) return null;
  const secret = findSecret(text, { unquotedValues: LITERAL_VALUE_FILE.test(path.basename(file)) });
  if (secret && !(CONTEXT_LABELS.has(secret) && TEST_FILE.test(file))) return secret;
  for (const match of text.matchAll(HOME_PATH)) {
    if (!GENERIC_USERS.has((match[1] ?? match[2]).toLowerCase())) return "local home path";
  }
  return null;
}

function scanFileName(file) {
  const name = path.basename(file);
  return ENV_FILE.test(name) && !ENV_TEMPLATE.test(name) ? { file, label: "environment file" } : null;
}

function scanLines(file, lines) {
  const findings = [];
  for (const { number, text } of lines) {
    const label = scanLine(file, text);
    if (label) findings.push({ file, line: number, label });
  }
  return findings;
}

// Hunk line counts decide what is content, so an added line that looks like a diff header is still
// scanned.
export function addedLines(patch) {
  const lines = [];
  let number = 0;
  let added = 0;
  let removed = 0;
  for (const raw of patch.split("\n")) {
    if (added > 0 || removed > 0) {
      if (raw.startsWith("+")) {
        lines.push({ number, text: raw.slice(1) });
        number += 1;
        added -= 1;
      } else if (raw.startsWith("-")) {
        removed -= 1;
      }
      continue;
    }
    const hunk = /^@@ -\d+(?:,(\d+))? \+(\d+)(?:,(\d+))? @@/.exec(raw);
    if (hunk) {
      removed = Number(hunk[1] ?? 1);
      number = Number(hunk[2]);
      added = Number(hunk[3] ?? 1);
    }
  }
  return lines;
}

export function scanStaged(cwd) {
  const root = git(["rev-parse", "--show-toplevel"], cwd).trim();
  const files = git(["diff", "--cached", "--name-only", "--no-renames", "--diff-filter=d", "-z"], root)
    .split("\0").filter(Boolean);
  return files.flatMap((file) => {
    const patch = git([
      "diff", "--cached", "--unified=0", "--no-color", "--no-ext-diff", "--no-textconv", "--no-renames",
      "--", `:(literal)${file}`
    ], root);
    return [scanFileName(file), ...scanLines(file, addedLines(patch))].filter(Boolean);
  });
}

export function scanTracked(cwd) {
  const root = git(["rev-parse", "--show-toplevel"], cwd).trim();
  return git(["ls-files", "-z"], root).split("\0").filter(Boolean).flatMap((file) => {
    const absolute = path.join(root, file);
    const metadata = fs.lstatSync(absolute, { throwIfNoEntry: false });
    if (!metadata?.isFile()) return [];
    const text = fs.readFileSync(absolute, "utf8");
    const lines = text.includes("\0")
      ? []
      : text.split(/\r?\n/).map((line, index) => ({ number: index + 1, text: line }));
    return [scanFileName(file), ...scanLines(file, lines)].filter(Boolean);
  });
}

function shellQuote(value) {
  return `'${value.replaceAll("'", `'\\''`)}'`;
}

export function installHook(cwd, scriptPath) {
  const root = git(["rev-parse", "--show-toplevel"], cwd).trim();
  const hook = path.join(path.resolve(root, git(["rev-parse", "--git-path", "hooks"], root).trim()), "pre-commit");
  const command = `node ${shellQuote(scriptPath)} scan`;
  let configured = "";
  try {
    configured = git(["config", "core.hooksPath"], root).trim();
  } catch {
    // Unset: hooks live in the repository's own Git directory.
  }
  if (configured) {
    throw new Error(`this repository uses core.hooksPath (${configured}); add this line to its pre-commit hook: ${command}`);
  }
  if (fs.existsSync(hook) && !fs.readFileSync(hook, "utf8").includes(HOOK_MARKER)) {
    throw new Error(`a pre-commit hook already exists; add this line to it: ${command}`);
  }
  fs.mkdirSync(path.dirname(hook), { recursive: true });
  fs.writeFileSync(hook, `#!/bin/sh\n${HOOK_MARKER}\nexec ${command}\n`);
  fs.chmodSync(hook, 0o755);
  return hook;
}

export function runScanCommand(argv, {
  cwd = process.cwd(),
  scriptPath,
  write = (line) => process.stdout.write(`${line}\n`)
} = {}) {
  const [mode, ...rest] = argv;
  if (rest.length || ![undefined, "--all", "--install-hook"].includes(mode)) {
    throw new Error("usage: 0th scan [--all | --install-hook]");
  }
  if (mode === "--install-hook") {
    write(`installed ${installHook(cwd, scriptPath)}`);
    return 0;
  }
  const findings = mode === "--all" ? scanTracked(cwd) : scanStaged(cwd);
  for (const { file, line, label } of findings) write(`${file}${line ? `:${line}` : ""}  ${label}`);
  if (!findings.length) return 0;
  write(`\n0th scan: ${findings.length} possible leak(s). Remove them, or add "${ALLOW_MARKER}" to a line that is safe.`);
  return 1;
}
