---
name: secrets
description: "Handles project credentials without exposing them: syncs 1Password references into local env files, and checks commits for leaked secrets and local paths. Use when a project needs API keys or env setup, a credential looks missing, a secret is being rotated, or a repo needs a leak check before commit or publishing."
---

# Secrets

Work with secret names and `op://` references, never with resolved values.

`0th` below means `node <this-skill-folder>/../../scripts/0th.mjs`.

## Rules

- Never read, print, search, or summarize a file that holds resolved secrets. Never dump the
  environment, cookies, or auth headers, and never trace a shell around credentials.
- Resolved values never enter chat, prompts, command arguments, logs, screenshots, diffs, or commits.
- Seed phrases, wallet private keys, personal logins, and production secrets never go in project env
  files.
- If a value may have leaked, name the kind of credential only, stop using it, and ask the user to
  rotate it.

## Set up or refresh a project

A project opts in with a tracked `.0th-secrets.json`:

```json
{
  "schema_version": 1,
  "environments": {
    "api": { "references": ".env.api.1password", "output": ".env.api.local" }
  }
}
```

The references file holds lines such as `API_KEY={{ op://vault/item/field }}`. Both files must be
gitignored, and the references file must have mode 600.

- `0th secrets check all`: confirm the generated files exist, are ignored, and are private.
- `0th secrets sync <environment|all>`: resolve references through the 1Password CLI (`op`).
- `0th secrets clean <environment|all>`: delete generated files.

Sync only for first setup, a missing file, or a rotation. The app then reads the generated file
through its normal env loader. The user signs in to 1Password themselves.

## When a credential looks missing

A variable missing from the current shell does not prove the credential is missing.

1. Run the app through its own env loader.
2. Run `0th secrets check`. Do not open the file.
3. Sync once if the file is missing or stale, then retry the real command.

If it still fails, report what you tried and the error without any values. A failed 1Password login
does not invalidate a file that was already generated.

## Check for leaks

- `0th scan`: added lines in staged changes.
- `0th scan --all`: every tracked file. Run it before making a repo public.
- `0th scan --install-hook`: run the check before each commit in this repo. Ask before installing it.

It reports file, line, and kind, never the value. Fix a real finding. If a line is safe, add
`0th:allow` to it. Do not bypass the hook with `--no-verify`.

The scan matches known shapes. In test files it skips generic passwords and bearer values, because
those are usually fake, but still reports real token formats. It does not check Git history, commit messages, or personal details
such as names, emails, and phone numbers, so review those yourself before publishing.
