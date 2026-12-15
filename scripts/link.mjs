import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import process from "node:process";

// Projects find this CLI at <state>/runtime/current/scripts/0th.mjs. Keep that path stable.
export function linkRuntime({ root, env = process.env, homeDir = os.homedir() }) {
  const state = env.OTH_SKILLS_STATE_DIR
    ? path.resolve(env.OTH_SKILLS_STATE_DIR)
    : env.XDG_STATE_HOME
      ? path.join(env.XDG_STATE_HOME, "0th-skills")
      : path.join(homeDir, ".0th", "skills");
  const link = path.join(state, "runtime", "current");
  const existing = fs.lstatSync(link, { throwIfNoEntry: false });
  if (existing && !existing.isSymbolicLink()) {
    throw new Error(`runtime link path exists and is not a symlink: ${link}`);
  }
  fs.mkdirSync(path.dirname(link), { recursive: true, mode: 0o700 });
  const temporary = `${link}.tmp-${process.pid}`;
  fs.rmSync(temporary, { force: true });
  fs.symlinkSync(root, temporary, "dir");
  fs.renameSync(temporary, link);
  return link;
}
