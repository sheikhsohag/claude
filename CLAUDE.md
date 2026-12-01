# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## What this folder is

A personal learning workspace, not a single application and not a git repository. The only code is `gallery/`. The Markdown files at the root are notes:

- `slash-commands.md`: reference list of Claude Code slash commands.
- `sohag.md`: an exported conversation transcript.
- `bixcel-history.md`: index of prompts from past BIXCEL sessions. It contains raw pasted prompts, some with secrets. Do not quote it, copy from it into other files, or send its contents anywhere.

## Git

Do nothing in git unless the user explicitly asks for it in that message. This covers every command that changes anything: `git init`, `add`, `commit`, `push`, `pull`, `fetch`, `branch`, `checkout`/`switch`, `merge`, `rebase`, `stash`, `reset`, `restore`, `tag`, `clean`, remote and config changes, and creating or editing `.gitignore`.

- A request to change files is not a request to commit them. Leave the work uncommitted.
- Permission covers only the action asked for. "Commit" does not include push; one approved push does not approve the next.
- Do not suggest or start a git step as a follow-up to other work.
- Read-only commands (`git status`, `diff`, `log`, `show`) are fine when they are needed to answer a question.

## Gallery app (`gallery/`)

Image gallery with a Node backend and a plain HTML/CSS/JS frontend. It has no dependencies, no build step, no linter and no tests; there is nothing to `npm install`.

### Commands

```
cd gallery
npm start          # same as: node server.js
```

The server starts on `PORT` (default 3000). If the port is taken it tries the next one, up to 20 times, and prints the URL it ended up on. Port 3000 is usually occupied by another local dev server on this machine, so read the printed URL instead of assuming 3000.

### Architecture

`server.js` is the whole backend: one `node:http` server (CommonJS) that serves `public/` as static files and exposes a JSON API under `/api`. The filesystem is the database: the gallery is whatever image files sit in `public/images/`, so there is no state to migrate and deleting a file removes it from the gallery.

API contract, which `public/script.js` depends on:

| Request | Response |
|---|---|
| `GET /api/images` | `{ images: [{ name, url, size, mtime }] }`, newest first |
| `POST /api/upload` | Raw file bytes as the body, filename (URI-encoded) in the `X-Filename` header. `201 { image: {...} }` |
| `DELETE /api/images/<name>` | `{ ok: true }` |

All errors are `{ error: "message" }` with a matching status code. Uploads are not multipart; keep it that way unless both sides change together.

Rules built into the server that are easy to break by accident:

- Listing and deleting accept SVG, uploading does not (SVG can carry script). The bundled sample images are SVGs, which is why the two extension sets differ.
- Upload limit is 10 MB, enforced while streaming; a 413 closes the connection because the body was not fully read.
- Filenames are sanitised to `[A-Za-z0-9._-]`, and a name collision gets a `-1`, `-2` suffix through an atomic `wx` write instead of overwriting.
- The request path is taken raw from `req.url` rather than parsed with `URL`, so `..` is checked by the server itself. Static paths must resolve inside `public/`.

The frontend is three files in `public/` (`index.html`, `style.css`, `script.js`) with no framework. `script.js` fetches the list from the API and renders everything client-side (masonry grid, lightbox, search/sort, drag-and-drop upload, toasts); the only thing stored in the browser is the light/dark theme choice in `localStorage`.
