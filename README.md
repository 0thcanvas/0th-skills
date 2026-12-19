# 0th Skills

Three skills for coding agents.

- **research** picks the right source for a question: X, YouTube, official docs, GitHub, or papers.
  It searches X through your signed-in Grok Build CLI, and searches YouTube and reads transcripts
  through yt-dlp. Neither needs an API key.
- **[browser](skills/browser/SKILL.md)** reuses the right signed-in conversation, checks image attachments
  and distinguishes preparing a Gemini draft from sending it.
- **secrets** syncs 1Password references into local env files and checks commits for leaked
  credentials and local paths.

There are no planning, building, or debugging skills here. Current models do that well without them.
For a stricter engineering process, use [pstack](https://github.com/cursor/plugins/tree/main/pstack).

## Install

Claude Code:

```text
/plugin marketplace add 0thcanvas/0th-skills
/plugin install 0th@0th
```

Other agents can load the `skills/` folder. Keep the repo together, because the secrets skill uses
`scripts/`.

| Feature | Needs |
|---|---|
| X search | [Grok Build](https://github.com/xai-org/grok-build), signed in with `grok login`, and Python 3 |
| YouTube search and transcripts | [yt-dlp](https://github.com/yt-dlp/yt-dlp), kept up to date, and Python 3 |
| Signed-in browser work | A host browser integration or Computer Use with a verified profile. Browser Kit is optional. |
| Env sync | 1Password CLI (`op`) and Node.js |
| Leak check | Git and Node.js |

## Commands

```bash
node scripts/0th.mjs secrets sync all     # resolve op:// references into gitignored env files
node scripts/0th.mjs scan                 # check staged changes
node scripts/0th.mjs scan --all           # check every tracked file
node scripts/0th.mjs scan --install-hook  # check before each commit in the current repo
node scripts/0th.mjs link                 # let other projects find this checkout
```

`link` points `~/.0th/skills/runtime/current` at this checkout. Run it from a clone you keep, not
from a plugin cache folder that changes with each update.

The leak check matches known secret shapes in files. It does not check Git history, commit messages,
or personal details such as emails and phone numbers.

## Older versions

Version 0.5.2 was the last one with the think, plan, build, debug, ship, and memory workflows. It is
still available at the [`v0.5.2`](https://github.com/0thcanvas/0th-skills/tree/v0.5.2) tag.

## Development

```bash
node --test tests/*.test.mjs
node scripts/0th.mjs scan --all
```
