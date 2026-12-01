# AntiGem Vercel Plugin — v2.0.0

## Release status
- Added a Manifest V3 background worker with real MCP tools.
- Added local credential storage and an authentication check.
- Added Vercel API tools for projects, deployments, named sandboxes, sandbox creation and snapshots.
- Added sandbox resource validation (vCPU/memory relationship).
- No API token is included in this repository.

## Files
- antigem-vercel/manifest.json: v2.0.0 manifest and MCP tool schemas.
- antigem-vercel/worker.js: Vercel REST API client and tool dispatcher.
- antigem-vercel/skills/antigem-vercel.md: setup and usage instructions.

## Setup in AntiGem
1. Update/install the plugin package from this repository.
2. Enable the plugin.
3. Add its MCP connection under MCP settings → Custom AntiGem Plugin MCP.
4. Call vercel_connection_status.
5. Configure a fresh token using vercel_save_token. Do not reuse a token exposed in chat or repository history.
6. Call vercel_connection_status again to verify authentication.

## Current tool coverage
- Connection status and token configuration.
- List projects and deployments.
- List sandboxes and snapshots.
- Create named sandboxes.
- Execute commands in a sandbox session.
- Create snapshots and delete snapshots.
- Permanently delete a named sandbox with explicit confirmation.
- Stop/resume, file transfer, public-port lifecycle management and live desktop operations are not included in this release.

## Security note
AntiGem documents chrome.storage.local as durable per-plugin storage. The token is stored there and redacted from tool output. Setup is performed through an MCP tool argument, so configure credentials only in a trusted local AntiGem session. Do not paste credentials into public chats or commit them to source control.
