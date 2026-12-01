# Claude Code slash commands

Most-used first. Typing `/` in the prompt box shows the exact list for your version, so treat that as the final word if anything here differs.

## Everyday

| Command | What it does |
|---|---|
| `/clear` | Starts a fresh conversation and empties the context. |
| `/resume` | Reopens an earlier session from a list (same as `claude -r`). |
| `/compact` | Summarises the conversation so far to free up context space. |
| `/model` | Switches the Claude model for this session. |
| `/context` | Shows how full the context window is and what is using it. |
| `/usage` | Shows your plan usage and limits. |
| `/usage-credits` | Shows or manages extra usage credits (`/extra-usage` is the old name). |
| `/rewind` | Rolls the conversation and file edits back to an earlier point. |
| `/memory` | Opens your CLAUDE.md and memory files for editing. |
| `/init` | Creates a CLAUDE.md for the current project by reading the code. |
| `/help` | Lists available commands. |

## Code work

| Command | What it does |
|---|---|
| `/code-review` | Reviews the current diff or a PR for bugs; `--fix` applies the fixes. |
| `/simplify` | Cleans up changed code for reuse and simplicity (no bug hunting). |
| `/security-review` | Reviews pending changes for security problems. |
| `/run` | Launches the project's app to see a change working. |
| `/ship` | Commits, pushes, opens a PR, reviews it and watches it until merged. |
| `/steward` | Watches the existing PR and handles CI failures and review comments. |

## Setup and settings

| Command | What it does |
|---|---|
| `/config` | Opens settings (theme, model, behaviour). |
| `/permissions` | Sets which tools and commands run without asking. |
| `/fewer-permission-prompts` | Scans your history and allowlists common safe commands. |
| `/mcp` | Manages MCP server connections and sign-in. |
| `/hooks` | Sets up commands that run automatically on events. |
| `/agents` | Creates and manages custom subagents. |
| `/plugin` | Installs and manages plugins. |
| `/add-dir` | Adds another folder to the working directories. |
| `/fast` | Toggles fast mode for quicker output. |
| `/statusline` | Configures the status line. |
| `/keybindings-help` | Helps customise keyboard shortcuts. |

## Automation

| Command | What it does |
|---|---|
| `/loop` | Repeats a prompt or command on an interval (e.g. `/loop 5m /foo`). |
| `/schedule` | Creates cloud tasks that run on a schedule or at a set time. |
| `/workflows` | Shows live progress of running multi-agent workflows. |
| `/artifacts` | Lists the artifacts (published pages) you own or were shared. |

## Info and account

| Command | What it does |
|---|---|
| `/insights` | Generates a report analysing your Claude Code sessions. |
| `/status` | Shows version, account and connection status. |
| `/doctor` | Checks the installation for problems. |
| `/export` | Saves the conversation to a file or clipboard. |
| `/login` / `/logout` | Signs in to or out of your account. |

## Installed skills (bug bounty set)

Descriptions here are taken from the skill names and listing; most of these skills had no description loaded when this list was written.

| Command | What it does |
|---|---|
| `/scope` | Checks what is in scope for a target. |
| `/recon` | Runs reconnaissance on a target. |
| `/surface` | Ranks the attack surface found. |
| `/hunt` | Hunts for vulnerabilities on a target. |
| `/chain` | Looks for ways to chain findings together. |
| `/validate` / `/triage` | Validates a finding before reporting. |
| `/report` | Writes the submission report. |
| `/autopilot` | Runs the whole loop: scope, recon, hunt, validate, report. |
| `/intel` | Gathers intelligence on a target. |
| `/token-scan` | Scans for leaked tokens and secrets. |
| `/remember` / `/pickup` / `/memory-gc` | Saves, resumes and cleans up hunt notes. |
