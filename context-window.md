# Context window

The context window is everything Claude can see at one moment. It is Claude's working memory for a session: anything outside it does not exist for Claude until it is read again.

It is measured in tokens, not characters or lines. A token is roughly three quarters of an English word; code and non-English text usually cost more tokens per word. The size depends on the model (commonly 200K tokens, with 1M on some models). `/context` shows the real number for the current session.

## What fills it

Everything below shares the same window, and all of it is sent to the model on every turn.

| Part | When it is loaded |
|---|---|
| System prompt and tool definitions | At session start, always present. |
| CLAUDE.md files (global and project) | At session start. |
| `MEMORY.md` index | At session start. Individual memory files are read only when needed. |
| MCP server instructions and tool schemas | At session start, or on demand for deferred tools. |
| Skill listings | At session start. A skill's full text loads only when it is invoked. |
| Your messages and Claude's replies | As the conversation goes on. |
| Tool calls and their results | Every file read, command output and search result stays in the window. |

Tool results are usually the biggest part. Reading one large file or dumping a long log can cost more than the whole conversation before it.

## What happens when it fills up

- Claude Code compacts automatically near the limit: older turns are replaced by a summary and the session continues.
- A summary is lossy. Exact wording, file contents and small decisions from early in the session can be dropped, so Claude may need to re-read files afterwards.
- A very full window also makes Claude less precise about early details, even before compaction happens.

## Commands

| Command | Effect on context |
|---|---|
| `/context` | Shows how full the window is and what is using it. |
| `/compact` | Summarises the conversation now to free space. Optional text after it says what to keep. |
| `/clear` | Empties the conversation and starts fresh. CLAUDE.md and memory are loaded again. |
| `/resume` | Reopens an earlier session with its context. |
| `/rewind` | Rolls the conversation back to an earlier point, which also drops the later context. |

## What survives outside the window

The window is temporary. These are the things that carry over between sessions:

- CLAUDE.md: instructions loaded every session.
- Memory files: facts Claude saved about you and the project.
- Files on disk and git history: Claude can read them again at any time.

If something must not be forgotten, it belongs in one of these, not only in the chat.

## Keeping it small

- Use `/clear` when switching to an unrelated task. Old context costs tokens and can mislead.
- Use `/compact` at a natural stopping point in a long task, before the automatic one picks its own moment.
- Ask for the part of a file you need, not the whole file, when the file is large.
- Keep CLAUDE.md short. It is paid for on every turn of every session.
- Subagents have their own separate window. Delegating a wide search keeps the file dumps out of the main one; only the final report comes back.
- Unused MCP servers still add instructions and tool lists. Disconnect the ones you do not use.
