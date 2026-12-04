---
name: Vercel Control and Sandbox Manager
description: Use the Vercel REST API tools in this plugin to inspect projects, deployments, sandboxes, snapshots, control a desktop with mouse/keyboard, capture screenshots, and transfer files.
---

# Vercel Control & Sandbox Manager v3.2.0

This plugin provides real Vercel REST API tools through its background worker.

## First-time setup
- Call `vercel_connection_status`.
- If not connected, configure a fresh Vercel API token with `vercel_save_token`. Never use a token pasted into a public chat, source file, GitHub repository or log.
- The token is stored in this plugin's `chrome.storage.local` and is not returned by the tool. AntiGem's documented API does not promise OS-keystore encryption; treat local plugin storage as sensitive, use a narrowly scoped token, and revoke it if exposed.
- Revoke any token exposed in chat or other logs and create a replacement.
- `vercel_save_token` accepts optional `teamId` and `projectId`, which become defaults.
- Change defaults later with `vercel_set_defaults`. `vercel_connection_status` reports both defaults.
- Tools accept `teamId` and `projectId`/`project` explicitly; these override the saved defaults.

## Available tools
- Credentials/defaults: `vercel_connection_status`, `vercel_save_token`, `vercel_set_defaults`.
- Discovery: `vercel_list_projects`, `vercel_list_deployments`, `vercel_list_sandboxes`, `vercel_list_snapshots`, `vercel_get_sandbox`, `vercel_get_session`, `vercel_list_sessions`.
- Lifecycle: `vercel_create_sandbox`, `vercel_create_desktop_sandbox`, `vercel_fork_sandbox`, `vercel_resume_sandbox`, `vercel_extend_sandbox_timeout`, `vercel_stop_sandbox`, `vercel_delete_sandbox`.
- Execution: `vercel_run_sandbox_command` (full shell string or executable + args, cwd defaults to `/vercel`; pass `wait: false` to return without waiting; `output` is collected from the API log stream).
- Desktop control: `vercel_desktop_setup`, `vercel_desktop_mouse` (move/click/doubleclick/down/up/drag/scroll), `vercel_desktop_keyboard` (type/key/press/hotkey).
- Screenshots: `vercel_screenshot` returns an MCP image block. Supply `url` for headless Chrome, or omit it to capture the X desktop.
- Files: `vercel_upload_local_files` (fast native Android → sandbox binary upload, 1-20 files, 25 MiB combined), `vercel_download_local_file` (sandbox → Android local storage, 25 MiB), plus `vercel_write_file`, `vercel_read_file`, `vercel_upload_file`, `vercel_download_file` for inline text/base64 and images.
- Fast file delivery: `vercel_share_file` (publish a file to a public URL), `vercel_fetch_url` (curl it into a sandbox in one call), `vercel_delete_deployment` (remove the temporary share). See the `antigem-file-share` skill for the full workflow.
- Snapshots: `vercel_create_snapshot`, `vercel_delete_snapshot` (already-expired snapshots are skipped, not reported as an error).

## Sandbox resource validation
- vCPU must be 1 or an even positive integer.
- Memory in MB must equal vCPU × 2048.
- `projectId` is required for creation but can come from the saved default.
- Sandbox names must match `^[A-Za-z0-9_-]{1,128}$`.
- Default region is `bom1`; default sandbox timeout is 5 minutes, desktop 30 minutes. Maximum timeout is 45 minutes (2700000 ms) on Hobby.
- `architecture` defaults to `amd64`; `x86_64` is converted automatically to `amd64`.
- Sandbox creation may incur account usage. Confirm the intended project, size, region and timeout with the user before creating.
- Hobby accounts cannot create persistent sandboxes when Snapshot Storage is full; use `persistent: false` or free/upgrade storage.
- `slug` is the **team** slug, never a project ID.

## API limits and behavior
- `vercel_list_snapshots`: maximum `limit` is 50; `project` is optional.
- `vercel_delete_sandbox`: set `deleteOrphanSnapshots: true` to remove orphan snapshots in the same call.
- `vercel_create_snapshot`: uses the v2 API and **terminates the source session** after capturing.
- `vercel_desktop_mouse` with `action: "scroll"` uses `direction: "up"|"down"` (xdotool buttons 4/5); `button` is for clicks/drags. `drag` requires `x2` and `y2`.
- `vercel_screenshot` with `fullPage: true` uses a 10000px-tall viewport — an approximation, not true DOM full-page capture.
- `vercel_download_file` and screenshots refuse files larger than 5 MB; use `vercel_read_file` or `vercel_run_sandbox_command` for larger text files. `vercel_share_file` also caps inline content at 5 MB; share a tar.gz instead for larger sets.
- A `vercel_share_file` URL is public to anyone who has it. The tool now requires `confirmPublic: true` after explicit user approval; its deployment persists until `vercel_delete_deployment` removes it. Never publish secrets.
- Native file transfer uses AntiGem's `antigemFiles` API and Vercel's binary filesystem endpoints, avoiding repeated shell/base64 chunks. It is limited to 25 MiB per batch and supports up to 20 files. Upload compression uses a built-in standards-compliant gzip/DEFLATE stored-block encoder, so older Android WebViews do not need `CompressionStream`. `remotePath` may be relative to `remoteDir`, or absolute when it is already inside `remoteDir`; absolute paths outside that directory and `.`/`..` path segments are rejected.
- API requests retry transient network failures, 429 and 5xx responses (honoring `Retry-After`).

## Safety
- Never print, echo, log or include the token in tool results.
- Never hardcode credentials in this repository.
- Ask for explicit confirmation before destructive actions (delete requires `confirm=true`; stopping a session is irreversible).
- Report API errors and returned status faithfully; never invent success or URLs.
- Vercel caps each sandbox command's output at roughly 1,500 characters. Screenshots and downloads read image files in parallel base64 chunks internally and return a complete MCP image block; keep plain-text command output short.
