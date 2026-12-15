#!/usr/bin/env node

import path from "node:path";
import process from "node:process";
import { fileURLToPath } from "node:url";
import { linkRuntime } from "./link.mjs";
import { runScanCommand } from "./scan.mjs";
import { runSecretsCommand } from "./secrets.mjs";

const SCRIPT = fileURLToPath(import.meta.url);

const USAGE = `Usage: node scripts/0th.mjs <command>

Commands:
  secrets <paths|output|check|sync|clean> [environment|all] [--manifest path]
  scan                  check staged changes for secrets and local paths
  scan --all            check every tracked file
  scan --install-hook   run the check before each commit in this repository
  link                  point the shared runtime path at this checkout
`;

function main([command, ...args]) {
  if (!command || command === "--help" || command === "-h") {
    process.stdout.write(USAGE);
    return 0;
  }
  if (command === "secrets") return runSecretsCommand(args);
  if (command === "scan") return runScanCommand(args, { scriptPath: SCRIPT });
  if (command === "link") {
    process.stdout.write(`${linkRuntime({ root: path.dirname(path.dirname(SCRIPT)) })}\n`);
    return 0;
  }
  throw new Error(`unknown command: ${command}`);
}

try {
  process.exitCode = main(process.argv.slice(2));
} catch (error) {
  process.stderr.write(`0th: ${error.message}\n`);
  process.exitCode = 1;
}
