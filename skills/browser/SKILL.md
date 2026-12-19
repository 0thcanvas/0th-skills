---
name: browser
description: "Use for signed-in browser tasks that need an existing account or conversation, especially Gemini web prompts and image attachments, tab reuse, and real Chrome verification. Skip public research, API-only work and isolated browser tests."
---

# Signed-in browser work

Follow the host's tool restrictions and the workspace's browser rules. When the user asks for a
web app, use that app. A separate API request may use a different account, model or history.

## Choose the right session

1. Identify the requested browser, profile and account before reading page content. Verify the
   browser and profile before listing tabs. A connector label like Chrome can refer to another
   Chromium browser. Keep personal profiles separate from agent work.
2. Prefer the native extension for routine interaction when it verifies the target. Use Browser Kit
   when available for exact Chrome identity, tab selection and extension debugging. Use Computer
   Use for native dialogs or UI gaps in the same verified window. If identity remains uncertain,
   stop and explain what could not be verified.
3. Reuse a matching tab by ID. Preserve drafts and unrelated conversations. Open a tab only when
   there is no suitable match, isolation is needed or the user requests one. Close only tabs you
   opened and leave requested results available.
4. Keep credentials, private URLs and session data out of logs. Avoid inspecting credential pages.
   Let the user handle sign-in when necessary.

## Gemini web

- Match the requested account and conversation on gemini.google.com. Use a supplied link or
  title. If several threads could be the requested continuation, ask which one. For independent
  work, use an empty composer or start a separate chat. Leave existing drafts intact.
- Check the requested model or mode. Confirm that each file is intended for Gemini before
  attaching it. Uploads can begin immediately, even if you never send the prompt.
- Use the attachment button and a scoped file chooser when available. Otherwise use the native
  picker in the same verified window. On macOS, Shift-Command-G accepts the exact file path.
  Verify filenames or previews and wait for upload completion. Check for duplicates before retrying.
- Fill the composer and check the text, attachments and destination. Leave a draft for a request
  to fill or prepare. When asked to run or send, submit once. After a timeout, check the outgoing
  turn before trying again. Distinguish files attached, prompt submitted and response received.

## When Browser Kit is available

The optional MCP server is called `bb-browser`. Require `browser_session_identity` to verify
the expected provider and profile. Then use `browser_tab_list` and `browser_tab_find`. Address
the existing tab directly. `browser_open` navigates and can replace a conversation. For a new tab,
refresh stale inventory and pass the applicable reason to `browser_tab_new`.

If the tools are missing, check `browser-kit mcp status --scope user` and `browser-kit session status`.
Follow the local launch instructions for the intended profile. Never reset a profile or stop an
unrelated session to resolve a conflict. Keep dependency upgrades separate from browser tasks.
