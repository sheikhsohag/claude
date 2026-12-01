# Project memory

Claude starts every session knowing nothing about earlier sessions. Memory is the set of files that are loaded at session start so that the project's context carries over.

"Project memory" means two different things in Claude Code.

| | Instruction files | Auto memory |
|---|---|---|
| Written by | You | Claude |
| Holds | Project instructions: how to run it, architecture, rules | Facts that the code and CLAUDE.md do not show: ongoing work, goals, constraints, your preferences |
| Lives in | The project folder | Your user folder |
| Shared with a team | Yes, if committed | No |

## Instruction files (you write them)

| File | Notes |
|---|---|
| `<project>\CLAUDE.md` | The usual place. |
| `<project>\.claude\CLAUDE.md` | Alternative place, loaded the same way. |
| `<project>\.claude\rules\*.md` | Rules split by topic. A `paths` list in the frontmatter limits a rule to matching files. |

If both `CLAUDE.md` and `.claude\CLAUDE.md` exist, both are loaded. Keep one, or the same rule ends up in two places and they drift apart.

## Auto memory (Claude writes it)

Location:

```
C:\Users\<you>\.claude\projects\<project-folder-name>\memory\
```

For this folder that is `C:\Users\<you>\.claude\projects\e--sohag-claude\memory\`.

It is not inside the project's own `.claude` folder. It holds personal information (name, preferences, work history), so it is kept outside the project where it cannot be committed and shared by accident.

### How it is organised

- One fact per file, with a short frontmatter block (`name`, `description`, `type`).
- `MEMORY.md` is the index: one line per memory file. Only the index is loaded every session; a memory file is read when it looks relevant.

| Type | What it holds |
|---|---|
| `user` | Who you are: role, skills, preferences. |
| `feedback` | How you want Claude to work, including corrections, with the reason. |
| `project` | Ongoing work, goals and constraints that the code does not show. |
| `reference` | Pointers to outside resources: URLs, dashboards, tickets. |

### How a memory gets created

- You ask: "remember that ...".
- Claude saves one by itself when you correct it or state a lasting preference.

It should not hold what the repo already records (code structure, git history, the contents of CLAUDE.md) or things that only matter to one conversation.

## Where to put what

| The information is | Put it in |
|---|---|
| A project rule or how-to that anyone working here needs | `CLAUDE.md` or `.claude\rules\` |
| A rule for certain file types only | `.claude\rules\<topic>.md` with `paths` |
| About you, or how you like Claude to work | Auto memory (ask Claude to remember it) |
| The same preference across all your projects | `C:\Users\<you>\.claude\CLAUDE.md` |

## Commands

| Command | What it does |
|---|---|
| `/memory` | Lists the loaded CLAUDE.md, rules and memory files and opens them for editing. |
| `/init` | Writes a first `CLAUDE.md` by reading the project. |
| `/context` | Shows how much of the context window the memory files use. |

Memory files are plain Markdown. They can be opened, edited or deleted by hand; a wrong memory should be deleted, not left in place.
