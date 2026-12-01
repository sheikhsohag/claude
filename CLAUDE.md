# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## What this folder is

A personal learning workspace, not a single application. It is a git repository (`origin` is `github.com/sheikhsohag/claude`, branch `main`). The only code is `gallery/`. The Markdown files at the root are notes:

- `slash-commands.md`: reference list of Claude Code slash commands.
- `sohag.md`: an exported conversation transcript.

## Spec-driven workflow

This project is spec-driven. Every feature, fix or behaviour change to code here goes through these steps, in order:

1. **Read spec**: read the existing specs in `docs/superpowers/specs/` that touch the same area, plus the code involved.
2. **Discuss**: tell the user what was found and settle the open decisions with them. No code yet.
3. **Write new spec**: save the agreed design as a new file in `docs/superpowers/specs/`, starting from `_template.md`.
4. **Execute**: implement exactly what the spec says, then verify it the way the spec's Verification section describes. If the work has to differ from the spec, update the spec first.

Spec file name: `index_date_feature.md`, e.g. `001_2026-12-01_gallery-rename-image.md`.

- `index`: three-digit running number, one higher than the highest spec already in the folder (`_template.md` does not count). The first spec is `001`.
- `date`: the day the spec is written, `YYYY-MM-DD`.
- `feature`: short kebab-case description.

Specs are a record of decisions: do not rewrite an old spec to match later work. Write a new one that says what it replaces.

Pure questions, explanations, note files, edits to `CLAUDE.md` or `.claude/`, and one-line fixes skip the workflow.

## Git

Do nothing in git unless the user explicitly asks for it in that message. This covers every command that changes anything: `git init`, `add`, `commit`, `push`, `pull`, `fetch`, `branch`, `checkout`/`switch`, `merge`, `rebase`, `stash`, `reset`, `restore`, `tag`, `clean`, remote and config changes, and creating or editing `.gitignore`.

- A request to change files is not a request to commit them. Leave the work uncommitted.
- Permission covers only the action asked for. "Commit" does not include push; one approved push does not approve the next.
- Do not suggest or start a git step as a follow-up to other work.
- Read-only commands (`git status`, `diff`, `log`, `show`) are fine when they are needed to answer a question.

## Gallery app (`gallery/`)

Image gallery with a Node backend and a plain HTML/CSS/JS frontend. It has no dependencies, no build step and no linter; there is nothing to `npm install`. The API tests use Node's built-in test runner.

### Commands

```
cd gallery
npm start          # same as: node server.js
npm test           # same as: node --test, runs test/api.test.js
```

The tests start the server themselves on a random port against a temporary folder, so they need no running server and never touch `public/images/`. The frontend has no tests.

The server starts on `PORT` (default 3000). If the port is taken it tries the next one, up to 20 times, and prints the URL it ended up on. Port 3000 is usually occupied by another local dev server on this machine, so read the printed URL instead of assuming 3000.

### Architecture

`server.js` is the whole backend: one `node:http` server (CommonJS) that serves `public/` as static files and exposes a JSON API under `/api`. It exports `createServer({ publicDir })`, which returns the server without listening, and listens only when run directly; the tests rely on that. The filesystem is the database: the gallery is whatever image files sit in `public/images/`, and an album is a folder directly inside it. There is no state to migrate; deleting a file removes it from the gallery, and adding a folder of images by hand adds an album.

API contract, which `public/script.js` depends on:

| Request | Response |
|---|---|
| `GET /api/images` | `{ images: [{ name, album, url, size, mtime }], albums: [{ name, count }] }`. Images from every album, newest first; `album` is `null` outside albums. `albums` includes empty ones, sorted by name. |
| `POST /api/albums` | JSON body `{ name }`. `201 { album: { name, count: 0 } }` with the cleaned-up name; `409` if it exists. |
| `POST /api/upload` | Raw file bytes as the body, filename (URI-encoded) in the `X-Filename` header, optional album (URI-encoded) in `X-Album`. `201 { image: {...} }` |
| `PATCH /api/images/<name>` or `/api/images/<album>/<name>` | JSON body `{ album }`, a name or `null`. Moves the image. `200 { image: {...} }` |
| `DELETE /api/images/<name>` or `/api/images/<album>/<name>` | `{ ok: true }` |

All errors are `{ error: "message" }` with a matching status code. Uploads are not multipart; keep it that way unless both sides change together.

Rules built into the server that are easy to break by accident:

- Listing and deleting accept SVG, uploading does not (SVG can carry script). The bundled sample images are SVGs, which is why the two extension sets differ.
- Upload limit is 10 MB, enforced while streaming; a 413 closes the connection because the body was not fully read.
- Filenames are sanitised to `[A-Za-z0-9._-]`, and a name collision gets a `-1`, `-2` suffix through an atomic `wx` write instead of overwriting.
- The request path is taken raw from `req.url` rather than parsed with `URL`, so `..` is checked by the server itself. Static paths must resolve inside `public/`.
- An album name is 1 to 50 characters of `[A-Za-z0-9._-]`, not starting or ending with a dot and not a Windows device name. Folders that do not fit, and folders inside an album, are ignored by every endpoint. Creating an album cleans the name up; everywhere else the name must already be valid and exist.
- Moving never overwrites: it copies with `COPYFILE_EXCL` under the first free `-1`, `-2` name, restores the modified time so the sort order holds, then deletes the original.
- There is no API to delete or rename an album.

The frontend is three files in `public/` (`index.html`, `style.css`, `script.js`) with no framework. `script.js` fetches the list from the API and renders everything client-side (album bar, masonry grid, lightbox, search/sort, drag-and-drop upload, move and new-album dialogs, toasts). An image is identified by album plus name (`imageKey`), not by name alone, because two albums can hold the same filename. The only thing stored in the browser is the light/dark theme choice in `localStorage`; the selected album resets to `All` on reload.
