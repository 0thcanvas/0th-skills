# Privacy Policy

0th Skills is a local plugin for Claude Code and Codex. The plugin does not include analytics, telemetry, or a remote service operated by 0th Canvas.

The plugin can read and write files in the workspace when the host agent is allowed to do so. Any data sent to Claude, Codex, GitHub, or other tools is governed by the user's configuration and those providers' policies.

X research sends your question to xAI through your own signed-in Grok Build CLI. YouTube research sends your search terms and video IDs to YouTube through your own yt-dlp. When you ask about your own bookmarks or feed, the agent reads them in a browser you are signed in to. Secret sync runs your own 1Password CLI and writes the result to a local file.

Browser tasks use the account already signed in to the selected profile. The destination site may receive a file as soon as it is attached, before the prompt is sent. The skill installs no browser extension or background service.

The secret-handling rules are in `skills/secrets/SKILL.md`: agents handle secret names and references, not resolved values.
