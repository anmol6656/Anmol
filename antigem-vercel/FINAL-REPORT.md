# AntiGem Vercel Plugin — v3.0.0

## Release status
- Manifest V3 background worker with 28 MCP tools backed by the real Vercel REST API.
- Local credential and default storage (`chrome.storage.local`); token is never returned by a tool.
- Projects, deployments, named sandboxes, sessions and snapshots are fully queryable.
- Full sandbox lifecycle: create, get, resume, fork, extend, stop and delete (with orphan-snapshot cleanup).
- Command execution, file read/write/upload/download, desktop control, screenshots and snapshot management are included.
- No API token is included in this repository.

## Files
- `manifest.json`: v3.0.0 manifest and MCP tool schemas.
- `worker.js`: Vercel REST API client, retry logic and tool dispatcher.
- `skills/antigem-vercel.md`: setup and usage instructions.

## Setup in AntiGem
1. Install/update the plugin package and enable it.
2. Add its MCP connection under MCP settings → Custom AntiGem Plugin MCP.
3. Call `vercel_connection_status`.
4. Configure a fresh token with `vercel_save_token`; optionally pass `teamId` and `projectId` there.
5. Use `vercel_set_defaults` any time to change the default team/project.
6. Call `vercel_connection_status` again to verify authentication and defaults.

Do not paste a token into public chats, source files, repositories or logs. Revoke any token that was exposed.

## Current tool coverage (28)
- Credentials/defaults: `vercel_connection_status`, `vercel_save_token`, `vercel_set_defaults`.
- Discovery: `vercel_list_projects`, `vercel_list_deployments`, `vercel_list_sandboxes`, `vercel_list_snapshots`, `vercel_get_sandbox`, `vercel_get_session`, `vercel_list_sessions`.
- Lifecycle: `vercel_create_sandbox`, `vercel_create_desktop_sandbox`, `vercel_fork_sandbox`, `vercel_resume_sandbox`, `vercel_extend_sandbox_timeout`, `vercel_stop_sandbox`, `vercel_delete_sandbox`.
- Execution: `vercel_run_sandbox_command` (shell string or executable + args; honors `wait`).
- Desktop: `vercel_desktop_setup`, `vercel_desktop_mouse` (scroll uses `direction`), `vercel_desktop_keyboard`.
- Screenshots: `vercel_screenshot`.
- Files: `vercel_write_file`, `vercel_read_file`, `vercel_upload_file`, `vercel_download_file`.
- Snapshots: `vercel_create_snapshot`, `vercel_delete_snapshot`.

## Fixes in v3.0.0
- `vercel_delete_sandbox` now sends `projectId` and supports `deleteOrphanSnapshots`; no more `400 missing required property projectId`.
- `vercel_create_snapshot` uses the documented `POST /v2/sandboxes/sessions/{sessionId}/snapshot` endpoint.
- Snapshot listing is capped at the API maximum of 50 per page, and `project` is optional.
- `vercel_fork_sandbox` honors `newName` and accepts `project`/the saved default project.
- `vercel_run_sandbox_command` honors `wait: false`.
- Mouse `scroll` uses xdotool buttons 4/5 via `direction` instead of repeating a left click.
- `fullPage` screenshots use a tall viewport; screenshot success detection is explicit.
- File writes report decoded byte counts; downloads reject files over 5 MB with a clear error instead of silently truncating.
- API retries now cover 429 and 5xx responses (honoring `Retry-After`); GET requests no longer send a JSON content type.
- Defaults for team and project can be saved, so explicit IDs are not needed on every call.
- Names are validated locally against Vercel's pattern; timeouts are capped at 45 minutes.
- `slug` is documented as the **team** slug, not a project ID.

## Fixes in v3.0.1
- `vercel_upload_file` / `vercel_write_file` no longer fail with `argument list too long` on files over ~100 KB: content is split into 32 KB binary chunks and appended in separate commands, then verified with a separate `wc -c`.
- File writes no longer report a false `Write failed` when the echoed command is truncated by Vercel's ~1500-character output cap; success is based on the verified byte count, not an inline `WROTE=` echo.
- `vercel_read_file` no longer silently truncates files at ~1500 characters; it now reads the full file (up to 5 MB) in base64 chunks and decodes UTF-8.
- Command-output collection ignores truncated JSON lines instead of leaking raw command text into tool results.

## Security note
AntiGem documents `chrome.storage.local` as durable per-plugin storage. The token is stored there and redacted from tool output. Setup happens through an MCP tool argument, so configure credentials only in a trusted local AntiGem session. Never commit credentials to source control.
