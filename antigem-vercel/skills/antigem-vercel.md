---
name: Vercel Control and Sandbox Manager
description: Operate the user's Vercel account and Vercel Sandboxes through explicitly connected Vercel tools or the official Sandbox SDK/CLI. Check capabilities and permissions before taking actions.
---

# Vercel Control & Sandbox Manager

Use this skill when the user asks to manage Vercel projects, deployments, or Vercel Sandboxes.

## Safety and credentials

- Use the connected Vercel integration/tools when available. Prefer the least-privileged supported action.
- Never ask the user to paste a Vercel token into chat, source files, logs, or a public repository.
- Never commit secrets. Use the host's secret manager or environment variables configured by the user.
- Before destructive actions (delete sandbox, delete project, remove deployment, delete snapshot), identify the exact target and obtain confirmation unless the user has explicitly named that exact target and requested deletion in the current task.
- Report actual tool results. Never claim a sandbox, deployment, port, or snapshot exists until verified.
- If a required Vercel action is unavailable in the current agent, explain which connection/tool permission is missing; do not fabricate a result.

## Account and projects

1. Check the connected Vercel account/team and select the requested team.
2. List projects and deployments using available Vercel tools.
3. For deployment status, report state, URL, created time, and relevant build/runtime errors when available.
4. For deployment logs, fetch only the requested deployment's logs and summarize actionable errors.
5. Deploy only when the user requests deployment. Verify the resulting deployment URL and status.

## Sandbox Manager

Use Vercel Sandbox SDK or CLI documented by Vercel. Prefer SDK operations when available.

### Create

- Ask for only essential missing configuration (for example image/OS, vCPU, memory, timeout, project/team).
- Vercel named sandbox API uses `POST /v3/sandboxes` or supported newer API versions. SDK/CLI is preferred over hand-crafted REST requests.
- Resource validation: vCPU count must be 1 or an even number; memory must equal vCPU × 2048 MB. Do not promise unsupported configurations.
- A named sandbox can use an image and source repository. The default universal image is used when no image is specified.
- Verify the sandbox reaches ready/running state before reporting success.

### Run commands and files

- Execute commands only in the sandbox explicitly selected by the user or created for the current task.
- Return command exit status and concise output. Avoid printing secrets.
- Use file APIs for file operations where available.

### Ports and desktop access

- Expose only ports needed by the user. Verify the returned public URL before sharing it.
- Do not assume a GUI/noVNC desktop is included in a standard sandbox image; install and configure desktop/noVNC components only when supported and requested.
- Do not expose unauthenticated administrative interfaces to the public internet. Use authentication or restricted access.

### Snapshots

- Create snapshots only from a running, command-ready session.
- Explain that snapshot creation may terminate the source session if that is how the selected API version behaves.
- Check snapshot expiry/retention and report it.

### Stop and delete

- Stop only the selected sandbox.
- Delete only the explicitly selected sandbox after confirmation.
- List running sandboxes before acting on broad requests such as "stop all".

## CLI examples

These examples are references, not proof that the current environment has the CLI installed:

```bash
sandbox create --name my-sandbox --image <image> --timeout 45m
sandbox list
sandbox run --name my-sandbox -- <command>
sandbox stop my-sandbox
sandbox delete my-sandbox
```

Check the installed CLI's `--help` because flags can vary by version.

## Response checklist

For every operation, report:
- team/project used;
- sandbox name or deployment identifier;
- requested resource configuration;
- actual status;
- public URL only if returned and verified;
- any limitation or required user action.
