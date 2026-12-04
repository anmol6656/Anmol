# AntiGem Vercel Plugin — v3.3.0

## Release status
- Manifest V3 background worker with 33 Vercel MCP tools.
- Project, deployment, sandbox, session, snapshot and desktop operations.
- Native binary file transfer between Android local storage and Vercel Sandboxes.
- Explicit confirmation required before publishing a file to a public URL.
- No API token is included in this repository.

## v3.3.0 upload compatibility fixes\n- Removed the hard dependency on Web `CompressionStream`; upload now uses a built-in gzip encoder with DEFLATE stored blocks, compatible with older Android WebViews/AntiGem runtimes.\n- `remotePath` accepts relative paths or absolute paths contained within `remoteDir`; validation errors now explain the actual rule. Traversal segments remain blocked.\n- Gzip output remains standards-compliant and is sent as one binary Vercel filesystem request.\n\n## v3.2.0 file-transfer improvements
- Added `antigemFiles` permission and native `chrome.antigem.stat/readFile/writeFile` integration.
- Added `vercel_upload_local_files`: uploads 1–20 local files in a single gzipped tar request to the Vercel Sandbox filesystem API. 25 MiB combined limit.
- Added `vercel_download_local_file`: downloads a sandbox file as binary and writes it directly to Android local storage. 25 MiB limit.
- Existing shell/base64 upload tools remain for inline content, with a 5 MiB safety ceiling.
- Public file sharing now requires `confirmPublic: true`; the URL is still public and must be cleaned up when no longer needed.

## Setup
1. Update the plugin to v3.3.0 from the AntiGem custom plugin repository.
2. Reconnect/enable the plugin if AntiGem requests it.
3. Run `vercel_connection_status`.
4. Configure a fresh, least-privilege Vercel token locally with `vercel_save_token`; do not use a token exposed in chat or source control.
5. Use `vercel_upload_local_files` with local file paths to transfer files to a sandbox, and `vercel_download_local_file` to save sandbox files back to the phone.

## File transfer example
Upload:
- sessionId: the active sandbox session
- remoteDir: `/vercel`
- files: `[{ "localPath": "/sdcard/Download/example.zip", "remotePath": "example.zip" }]`

Download:
- sessionId: the active sandbox session
- remotePath: `/vercel/output.zip`
- localPath: `/sdcard/Download/output.zip`

## Remaining limitations
- Native file transfer is limited to 25 MiB per batch and 20 files per batch. Upload compression is compatibility-first (stored DEFLATE blocks), so gzip size is close to the uncompressed tar size; this trades compression ratio for runtime compatibility.
- The tool needs a local path; AntiGem's chat attachment UI does not automatically pass a file handle to every custom plugin tool. If an attachment is only visible to the model and no local path is exposed, use its saved local path.
- No resumable/chunked upload for files above 25 MiB yet.
- Plain-text command output remains subject to Vercel's command API output limit.
- Desktop streaming/noVNC is not a native binary file-transfer feature; it uses the desktop sandbox's configured ports and separate networking.
- `chrome.storage.local` is persistent plugin storage, not documented as OS-keystore encrypted. Use a least-privilege token and revoke exposed credentials.

## Security
- No token is committed to source control.
- The token is never returned in tool output.
- Public share deployments require explicit confirmation and should be deleted after use.
- Arbitrary sandbox command execution is powerful: use only on sandboxes you own and review commands before running destructive operations.

## Verification performed
- Worker parses successfully with JavaScript syntax validation.
- Gzip output has the expected gzip magic header; the compatibility encoder no longer references `CompressionStream`.
- Path checks accept the reported `/vercel/...source..zip` absolute path and its relative equivalent, while rejecting traversal (`../`) paths.
- These are static/local checks only. A real upload still needs to be exercised inside the user's AntiGem runtime with the actual local file and a valid Vercel session; this repository change does not claim that remote end-to-end test has run.
