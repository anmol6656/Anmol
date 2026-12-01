---
name: Vercel Control and Sandbox Manager
description: Use the Vercel REST API tools in this plugin to inspect projects, deployments, sandboxes and snapshots, and create named sandboxes.
---

# Vercel Control & Sandbox Manager v2

This plugin provides real Vercel REST API tools through its background worker.

## First-time setup
- Call vercel_connection_status.
- If not connected, configure a fresh Vercel API token with vercel_save_token. Do not use a token pasted into a public chat, source file, GitHub repository, or logs.
- The token is stored in this plugin's local chrome.storage.local and is not returned by the tool.
- Revoke any token exposed in chat or other logs and create a replacement.
- Optional teamId supplied during setup becomes the default team.

## Available tools
- vercel_connection_status: validate the stored credential.
- vercel_list_projects: list projects.
- vercel_list_deployments: list deployments.
- vercel_list_sandboxes: list named sandboxes.
- vercel_create_sandbox: create a named sandbox.
- vercel_list_snapshots: list snapshots.

## Sandbox resource validation
- vCPU must be 1 or an even positive integer.
- Memory in MB must equal vCPU × 2048.
- A project ID is required.
- Default region is bom1; default timeout is 5 minutes.
- Sandbox creation may incur account usage. Confirm the intended project, size, region and timeout with the user before creating.

## Safety
- Never print, echo, log, or include the token in tool results.
- Never hardcode credentials in this repository.
- Ask for explicit confirmation before destructive actions. This release does not implement delete/stop operations.
- Report API errors and returned status faithfully; never invent success or URLs.
