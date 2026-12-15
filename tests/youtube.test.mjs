import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";

const ROOT = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const SCRIPT = path.join(ROOT, "skills", "research", "scripts", "youtube.py");
const ID = "abcdefghijk";

// Stands in for yt-dlp: logs its arguments, prints canned metadata, and writes canned captions.
const FAKE = `#!/usr/bin/env python3
import json, os, sys
args = sys.argv[1:]
root = os.path.dirname(os.path.abspath(__file__))
with open(os.path.join(root, "log"), "a") as fh:
    fh.write(json.dumps(args) + "\\n")
if "--load-info-json" in args:
    out = args[args.index("--output") + 1].replace("%(ext)s", "x.json3")
    with open(out, "w") as fh:
        json.dump({"events": [
            {"tStartMs": 0},
            {"tStartMs": 0, "segs": [{"utf8": "first"}, {"utf8": " words"}]},
            {"tStartMs": 900, "segs": [{"utf8": "\\n"}]},
            {"tStartMs": 1000, "segs": [{"utf8": "continue"}]},
            {"tStartMs": 3661000, "segs": [{"utf8": "later"}]}]}, fh)
else:
    print(open(os.path.join(root, "reply")).read())
`;

function setup(t, reply) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "0th-yt-"));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const bin = path.join(dir, "yt-dlp");
  fs.writeFileSync(bin, FAKE, { mode: 0o755 });
  fs.writeFileSync(path.join(dir, "reply"), reply);
  const run = (...args) =>
    spawnSync("python3", [SCRIPT, ...args], {
      encoding: "utf8",
      env: { ...process.env, YTDLP_BIN: bin, PYTHONIOENCODING: "utf-8" }
    });
  const calls = () => {
    const log = path.join(dir, "log");
    return fs.existsSync(log) ? fs.readFileSync(log, "utf8").trim().split("\n").map((line) => JSON.parse(line)) : [];
  };
  return { run, calls };
}

const video = (extra) => JSON.stringify({ title: "A demo", channel: "Chan", upload_date: "20261201", duration: 61, ...extra });

test("search lists videos and drops channels", (t) => {
  const rows = [
    { id: ID, title: "A demo", channel: "Chan", duration: 61, view_count: 1234, timestamp: 1796688000 },
    { id: "UC0123456789012345678901", title: "A channel" }
  ];
  const { run } = setup(t, rows.map((row) => JSON.stringify(row)).join("\n"));
  const result = run("search", "demo");
  assert.equal(result.status, 0, result.stderr);
  assert.match(result.stdout, /A demo\n {2}https:\/\/www\.youtube\.com\/watch\?v=abcdefghijk\n {2}Chan \| ~2026-12-08 \| 1:01 \| 1,234 views/);
  assert.doesNotMatch(result.stdout, /A channel/);
});

test("search encodes the query when it filters by date", (t) => {
  const { run, calls } = setup(t, "");
  assert.match(run("search", "a&sp=x", "--since", "week").stdout, /No videos found/);
  assert.equal(calls()[0].at(-1), "https://www.youtube.com/results?search_query=a%26sp%3Dx&sp=EgIIAw%3D%3D");
});

test("transcript merges fragments into timestamped blocks", (t) => {
  const { run } = setup(t, video({ language: "en", subtitles: { en: [] }, chapters: [{ start_time: 5, title: "Setup" }] }));
  const result = run("transcript", `https://youtu.be/${ID}?t=3`);
  assert.equal(result.status, 0, result.stderr);
  assert.match(result.stdout, /Chan \| 2026-12-01 \| 1:01 \| captions: human \(en\)/);
  assert.match(result.stdout, /\[0:05\] Setup/);
  assert.match(result.stdout, /\[0:00\] first words continue\n\[1:01:01\] later/);
});

test("a dubbed video uses the spoken language, not the first dub", (t) => {
  const { run, calls } = setup(t, video({ language: "ja", automatic_captions: { "ar-orig": [], en: [], "ja-orig": [] } }));
  assert.match(run("transcript", ID).stdout, /captions: auto \(ja-orig\)/);
  assert.ok(calls()[1].includes("--write-auto-subs"));
});

test("a machine translation or dub is labelled as one", (t) => {
  const { run } = setup(t, video({ language: "ja", automatic_captions: { fr: [], "de-orig": [], "ja-orig": [] } }));
  assert.match(run("transcript", ID, "--lang", "fr").stdout, /captions: auto-translated \(fr\)/);
  assert.match(run("transcript", ID, "--lang", "de").stdout, /captions: auto-translated \(de-orig\)/);
});

test("a video without captions exits 3", (t) => {
  const { run } = setup(t, video({ subtitles: { live_chat: [] } }));
  const result = run("transcript", ID);
  assert.equal(result.status, 3);
  assert.match(result.stderr, /No captions/);
});

test("anything that is not a YouTube video is rejected before yt-dlp runs", (t) => {
  const { run, calls } = setup(t, "{}");
  for (const value of [`https://evil.com/watch?v=${ID}`, `https://notyoutube.com/watch?v=${ID}`, "https://www.youtube.com/@chan", "--exec=x"]) {
    assert.equal(run("transcript", "--", value).status, 2, value);
  }
  assert.deepEqual(calls(), []);
});
