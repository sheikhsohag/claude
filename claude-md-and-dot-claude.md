# CLAUDE.md and the `.claude` folder

Two ways to customise Claude Code. They look similar but work differently:

- `CLAUDE.md` is instructions written in plain language. Claude reads it and tries to follow it.
- `.claude/` holds configuration. The Claude Code program enforces it, so Claude cannot skip it.

Rule of thumb: if it is a preference or project knowledge, write it in `CLAUDE.md`. If it must happen every time without exception, put it in `settings.json` as a permission or a hook.

Details change between versions. `/memory`, `/permissions`, `/hooks` and `/config` show what is active in your install.

## CLAUDE.md

### Where it lives

| File | Applies to | Shared with team |
|---|---|---|
| `C:\Users\<you>\.claude\CLAUDE.md` | Every project on this machine | No |
| `<project>\CLAUDE.md` or `<project>\.claude\CLAUDE.md` | That project | Yes, if committed |
| `<project>\<subfolder>\CLAUDE.md` | That subfolder, loaded when Claude works with files there | Yes, if committed |

All files that apply are loaded together at session start and go into the context window. They are paid for in tokens on every turn, so keep them short.

### What to put in it

- Commands that cannot be guessed: how to build, test, run one test, start the app.
- Architecture that needs several files to understand.
- Rules for how Claude should work here: branch conventions, what not to touch, how to verify a change.
- Environment facts: paths, ports, hostnames, what Claude has no access to.

### What to leave out

- Anything Claude can see by reading the code or the file tree.
- Generic advice ("write clean code", "handle errors").
- Secrets. The file is plain text and often committed.
- Long reference material. Put it in a separate file and point to it.

### Writing rules that get followed

- Be specific. "Run `npm test` before saying a change is done" works better than "test properly".
- Say why when the reason is not obvious. Claude applies a rule better when it knows what it protects.
- One rule in one place. Contradicting rules across the global and project files give unpredictable results.
- Review it now and then and delete rules that no longer apply.

### Useful bits

| Thing | What it does |
|---|---|
| `/init` | Reads the project and writes a first `CLAUDE.md`. |
| `/memory` | Opens the CLAUDE.md and memory files for editing. |
| `@path/to/file.md` inside CLAUDE.md | Imports another file, so the main file stays short. |

## The `.claude` folder

### Two levels

| Location | Scope |
|---|---|
| `C:\Users\<you>\.claude\` | You, across all projects |
| `<project>\.claude\` | One project |

### What is inside

| Path | Purpose | Commit it? |
|---|---|---|
| `settings.json` | Permissions, hooks, environment variables | Yes (project level) |
| `settings.local.json` | The same, for you only | No |
| `commands\<name>.md` | A custom slash command, run as `/<name>` | Yes |
| `skills\<name>\SKILL.md` | A skill: instructions Claude loads when the task matches | Yes |
| `agents\<name>.md` | A custom subagent with its own prompt and tools | Yes |
| `projects\` (user level only) | Session history and memory per project | Never, it is outside the repo |

A dot at the start of the name does not make git ignore it. If `settings.local.json` must stay out of the repo, check that it is in `.gitignore`.

### settings.json

```json
{
  "permissions": {
    "allow": ["Bash(npm run test:*)", "Bash(git status)"],
    "ask": ["Bash(git push:*)"],
    "deny": ["Read(./.env)", "Bash(rm -rf:*)"]
  },
  "env": {
    "NODE_ENV": "development"
  },
  "hooks": {
    "PostToolUse": [
      {
        "matcher": "Edit|Write",
        "hooks": [{ "type": "command", "command": "npx prettier --write ." }]
      }
    ]
  }
}
```

- `allow` runs without asking, `ask` always asks, `deny` is blocked. When rules overlap, `deny` wins, then `ask`, then `allow`.
- A hook is a shell command that Claude Code runs on an event (before or after a tool call, at session start, when Claude stops). Use it for anything that starts with "every time" or "whenever".

### Which setting wins

Highest first:

1. Managed settings from an organisation
2. Command line options
3. `<project>\.claude\settings.local.json`
4. `<project>\.claude\settings.json`
5. `C:\Users\<you>\.claude\settings.json`

### Custom slash command

`.claude\commands\review-api.md`:

```markdown
---
description: Review the API routes for missing validation
---

Read every route file under `routes/` and list endpoints that accept input without validating it.
```

Typing `/review-api` sends that text to Claude as the request.

### Skill

`.claude\skills\deploy\SKILL.md`:

```markdown
---
name: deploy
description: Use when the user asks to deploy or release this project
---

1. Run the tests.
2. Build.
3. Print the deploy steps for the user to run.
```

Only the name and description are loaded at session start. The body loads when Claude decides the task matches, or when you type `/deploy`.

## Which one to use

| You want | Use |
|---|---|
| Claude to know how the project is built and run | `CLAUDE.md` |
| Claude to follow a working style or convention | `CLAUDE.md` |
| A command to never run, or to run without a prompt | `permissions` in `settings.json` |
| Something to happen automatically on every edit or at session end | `hooks` in `settings.json` |
| A prompt you type often | `commands\` |
| A multi-step procedure Claude should pick up by itself | `skills\` |
| A specialised helper with limited tools | `agents\` |
| Claude to remember a fact about you between sessions | Memory (ask Claude to remember it) |
