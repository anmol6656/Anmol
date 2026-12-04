---
name: antigem-file-share
title: Fast file delivery to a Vercel Sandbox via a temporary public URL
description: Use vercel_share_file, vercel_fetch_url and vercel_delete_deployment to publish a file to a short-lived public HTTPS URL and pull it into any sandbox in one curl command. Use when a file must reach one or many sandboxes quickly, or when repeated chunked vercel_upload_file calls are too slow.
---

# Fast file delivery into a Vercel Sandbox

## When to use this
- The user attaches a file in chat and wants it inside a sandbox quickly.
- The same file must be delivered to **several** sandboxes, or to sandboxes created later.
- `vercel_upload_file` is too slow because each 32 KB chunk is a separate API round trip.

If the file is needed in **only one** sandbox and it is small, `vercel_upload_file` is simpler — skip this skill.

## Tools

### 1. `vercel_share_file` — publish a file to a public URL
Reads the file content (the agent supplies it; the plugin cannot read the phone's filesystem), creates a static Vercel deployment and returns a public HTTPS URL.

Arguments:
- `content` (required): the file content — plain UTF-8 text, or base64 when `encoding: "base64"`.
- `encoding`: `"utf8"` (default) or `"base64"`.
- `file`: relative path used in the URL, e.g. `"app.tar.gz"`, `"data/config.json"` (default `"file.bin"`).
- `name`: lowercase DNS-safe project name for the share deployment (default `"antigem-file-share"`).
- `project` / `projectId`: optional — deploy into an existing project instead of the share project.
- `target`: `"preview"` (default) or `"production"`.

Returns `{ok, url, deploymentId, file, bytes, sha256, readyState}`. The deployment is usually `READY` immediately; the tool polls until it is.

Limits: 5 MB per inline file. Larger files should be uploaded with `vercel_upload_file` into a single sandbox instead.

**Security:** the URL is public to anyone who has it. Use it only for non-secret files, and delete the deployment when finished. Do not pass tokens or credentials in `content`.

### 2. `vercel_fetch_url` — pull the URL into a sandbox
One tool call runs a single shell command in the sandbox: `mkdir`, `curl -fsSL --retry 3`, optional checksum verification, optional tar extraction.

Arguments:
- `sessionId` (required), `url` (required), `path` (required destination, e.g. `/vercel/app.tar.gz`).
- `cwd`, `timeout` (default 120 s), `teamId`, `slug`.
- `sha256`: optional 64-character hex digest; checked with `sha256sum -c -` before extraction.
- `extract: true`: run `tar -xzf <path>` into the file's parent directory.

Returns `{ok, path, bytes, extracted, output}`. A non-zero curl, a failed checksum or a failed extraction produces an error, never a false success.

### 3. `vercel_delete_deployment` — remove the temporary share
Arguments: `deploymentId` (or `url`), `confirm: true`. Always clean up after the sandbox has fetched the file — a deployment is permanent until deleted.

## Standard workflow

1. **Get the file content.** The user attaches a file in chat; locate the local path and read it. Use base64 for binary files.
2. **Publish it.** Call `vercel_share_file` with `content`, `encoding`, `file` and the returned `sha256`.
3. **Fetch it into the sandbox.** Call `vercel_fetch_url` with the `url`, `path`, the same `sha256`, and `extract: true` if it is an archive.
4. **Verify.** `vercel_read_file` or `vercel_run_sandbox_command` (e.g. `ls -l`, `sha256sum`) confirms the result.
5. **Clean up.** Call `vercel_delete_deployment` with the `deploymentId` and `confirm: true`.

## Many files at once
Pack them into one archive and share the archive:
```
tar -czf /tmp/share.tar.gz -C <folder> .
```
Then `vercel_share_file` with `file: "share.tar.gz"`, and `vercel_fetch_url` with `extract: true`. One publish call, one fetch call, regardless of file count.

## Why this is fast
The old path issues one Vercel `/cmd` API request per 32 KB chunk plus directory creation and verification. The URL path issues **one** `/cmd` request; the bytes travel directly between the sandbox and the CDN at full network speed, with no base64 argv chunking and no output-cap problems.

## Failure notes
- `url must start with http:// or https://` — the tool deliberately rejects non-HTTP schemes.
- `Fetch failed: ...` — inspect the returned output: 404 (bad URL), connection error (host unreachable from the sandbox), checksum mismatch (corrupt transfer) or extraction error (not a tar archive).
- `File is too large for an inline share` — split the archive or use `vercel_upload_file` directly.
- Deleting a deployment requires `confirm: true`; this is irreversible.
