# Gallery albums

- **Date:** 2026-12-01
- **Requested by:** Sohag
- **Replaces:** none

## Goal

Let the gallery group images into albums. A user can create an album, upload straight into it, look at one album at a time, and move an image from one album to another.

The gallery keeps its main property: the filesystem is the database. An album is a folder, so dropping a folder of images into `public/images/` by hand makes an album appear.

## Current behaviour

- Every image is a file directly inside `gallery/public/images/`. Subfolders are ignored: `listImages` in `gallery/server.js` skips anything that is not a file.
- `GET /api/images` returns `{ images: [{ name, url, size, mtime }] }`, newest first.
- `POST /api/upload` writes the raw body into `public/images/` under a sanitised name taken from the `X-Filename` header (`sanitizeFilename`, `writeUnique`).
- `DELETE /api/images/<name>` accepts a plain filename only and rejects any `/` or `\` (`deleteImage`).
- `server.js` starts listening as soon as it is loaded and always uses `gallery/public`, so it cannot be run against a throwaway folder.
- `public/script.js` renders one flat grid with search and sort. The only thing kept in the browser is the theme, in `localStorage`.
- There are no tests and no `npm test` script.

## Design

### Storage

- An album is a directory directly inside `public/images/`. An empty directory is an empty album.
- Images directly inside `public/images/` have no album. The 9 images there today stay where they are.
- Albums are one level deep. A directory inside an album is ignored.
- A directory counts as an album only when its name is a valid album name (below). Other directories, and any whose name starts with `.`, are ignored by every endpoint.

### Album names

A valid album name matches `^[A-Za-z0-9_-][A-Za-z0-9._-]{0,49}$`, does not end with `.`, and its part before the first dot is not a Windows device name (`con`, `prn`, `aux`, `nul`, `com0`–`com9`, `lpt0`–`lpt9`, any case): 1 to 50 characters from `[A-Za-z0-9._-]`, not starting or ending with a dot.

When an album is created, the requested name is cleaned up in this order before the check:

1. Trim whitespace.
2. Replace every character outside `[A-Za-z0-9._-]` with `-`.
3. Remove leading and trailing dots.
4. If the part before the first dot is a Windows device name, prefix the name with `album-`.
5. Cut to 50 characters, then remove trailing dots again.

If nothing is left, the request fails with `400 { error: "Album name is empty." }`. The response carries the cleaned name, which is the name the album has from then on.

Everywhere else (upload target, move target, the album part of an image path) the name is not cleaned up. It must already be valid, otherwise `400 { error: "Invalid album name." }`; if it is valid but no such directory exists, `404 { error: "Album not found." }`.

### API

Image objects gain an `album` field and the URL includes the album:

```json
{ "name": "beach.jpg", "album": "trip", "url": "/images/trip/beach.jpg", "size": 48213, "mtime": 1764590000000 }
```

`album` is `null` for an image with no album, and its `url` stays `/images/<name>`. Each path segment of `url` is URI-encoded separately.

| Request | Response |
|---|---|
| `GET /api/images` | `200 { images: [...], albums: [{ name, count }] }`. `images` holds every image, with and without an album, newest first as today. `albums` lists every album including empty ones, sorted by name; `count` is the number of images in it. |
| `POST /api/albums` | Body is JSON `{ "name": "<requested name>" }`, at most 1 KB. `201 { album: { name, count: 0 } }`. `400` when the body is not JSON, `name` is not a string, or the name is empty after clean-up. `409 { error: "Album already exists." }` when the directory exists (on Windows this includes a name that differs only in case). |
| `POST /api/upload` | As today, plus an optional `X-Album` header holding a URI-encoded album name. Missing or empty header means no album. The file is written into that album. `201 { image }`. |
| `PATCH /api/images/<name>` and `PATCH /api/images/<album>/<name>` | Moves the image. Body is JSON `{ "album": "<target>" }` or `{ "album": null }` (null means no album), at most 1 KB. `200 { image }` with the image as it is after the move. |
| `DELETE /api/images/<name>` and `DELETE /api/images/<album>/<name>` | `200 { ok: true }`, as today. |

Rules:

- The part after `/api/images/` is split on `/`. One segment is an image with no album; two segments are album then image; anything else is `400 { error: "Invalid image name." }`. Each segment is URI-decoded on its own and must pass today's plain-name check (no `/`, `\`, `:`, NUL, not `.` or `..`).
- Wrong method on `/api/images/...` is `405` with `Allow: DELETE, PATCH`. Wrong method on `/api/albums` is `405` with `Allow: POST`.
- Move, `PATCH` body: `album` must be a string or `null`, otherwise `400 { error: "Body must be { album: string | null }." }`.
- Move to the album the image is already in: nothing changes on disk, `200 { image }`.
- Move when the source image does not exist: `404 { error: "Image not found." }`.
- Move never overwrites. If the target already has a file with that name, the moved file gets the same `-1`, `-2` suffix that uploads get, and the response carries the new name.
- Move keeps the file's modified time, so the image does not jump to the top of "newest first".
- Move works for every listable extension, including SVG. Upload still refuses SVG.
- The 10 MB limit, filename sanitising and `wx` collision handling for uploads are unchanged; they now apply inside the target directory.

### Server structure

`server.js` stays one file. It exports a factory, `createServer({ publicDir })`, that returns the `http.Server` without listening, and it listens only when run directly (`require.main === module`). `npm start` and `node server.js` behave exactly as today, including the port fallback. The factory exists so tests can run the server against a temporary folder on a random port.

### UI

- An album bar sits under the header: `All`, `No album`, one entry per album, then `+ New album`. Each entry shows its image count. The bar scrolls sideways when it does not fit.
- Selecting an entry filters the grid to that album. `All` shows every image. Search and sort apply within the selection. Counts in the bar ignore the search text.
- The selection is not stored. A reload returns to `All`.
- `+ New album` opens a small dialog with one text field (not `window.prompt`). On success the new album is added to the bar and selected. A server error is shown inside the dialog and the dialog stays open.
- Uploading by button or drag-and-drop sends the files to the selected album. With `All` or `No album` selected they go to no album.
- An album with no images shows the empty state with the text "This album is empty." and the usual upload button. `No album` with no images shows "No images outside albums".
- Each card and the lightbox get a Move button. It opens a dialog listing `No album` and every album except the one the image is in. When there is nowhere to move to, the dialog says so and offers only Cancel. Choosing one moves the image at once and shows a toast, e.g. "Moved to trip". Escape or Cancel closes the dialog without moving.
- After a move, the bar counts update. If the image no longer belongs to the current selection it leaves the grid; in the lightbox the viewer goes to the next image, or closes when none is left. If it still belongs (the `All` view), the lightbox stays on it.
- In the `All` view each card shows the album name of its image. Images with no album show no label.
- Delete works as today for images in any album.

### Tests and docs

- `gallery/test/api.test.js` uses Node's built-in `node:test` and `node:assert`, with no dependencies. Each test starts the server through `createServer` on port 0 against a fresh temporary directory and closes it afterwards.
- `package.json` gets `"test": "node --test"`.
- The Gallery section of the root `CLAUDE.md` is updated: the API table, the albums rules, the `npm test` command, and the sentence saying there are no tests.

## Out of scope

- Deleting an album. An album is removed by deleting its folder by hand.
- Renaming an album.
- Albums inside albums.
- Moving several images at once, or moving by dragging a card onto the album bar.
- Album cover images.
- Remembering the selected album across reloads.

## Verification

Run from `gallery/`. Stop the server when done.

1. `npm test`: every test passes.
2. `npm start`, and read the printed URL into `BASE` (port 3000 is usually taken).
3. Create an album and check the folder exists:
   `curl -s -X POST "$BASE/api/albums" -d '{"name":"My Trip"}'` returns `201` with name `My-Trip`; `ls public/images/My-Trip` succeeds. Repeating the call returns `409`.
4. Upload into it:
   `curl -s -X POST "$BASE/api/upload" -H "X-Filename: a.png" -H "X-Album: My-Trip" --data-binary @<some png>` returns an image with `"album":"My-Trip"`; the file is at `public/images/My-Trip/a.png` and `curl -sI "$BASE/images/My-Trip/a.png"` is `200`.
5. List: `curl -s "$BASE/api/images"` shows that image with its album, the 9 existing images with `"album":null`, and `albums` containing `{"name":"My-Trip","count":1}`.
6. Move out and back:
   `curl -s -X PATCH "$BASE/api/images/My-Trip/a.png" -d '{"album":null}'` returns `"album":null`; the file is now at `public/images/a.png` with the same modified time. Upload a second `a.png` into the album, move the first one back, and confirm it arrives as `a-1.png` and nothing was overwritten.
7. Rejections: `X-Album: nope` on upload is `404`; `PATCH` to `{"album":"nope"}` is `404`; `DELETE "$BASE/api/images/..%2F..%2Fserver.js"` and `DELETE "$BASE/api/images/My-Trip/..%2Fa.png"` are `400`; `server.js` is still there.
8. Delete: `curl -s -X DELETE "$BASE/api/images/My-Trip/a-1.png"` returns `{"ok":true}` and the file is gone.
9. In the browser at `BASE`: the album bar shows the counts; create an album from `+ New album`; drop an image while it is selected and see it land there; move a card to another album and watch both counts change; open the lightbox, move from there; reload and confirm the view is back on `All`.
10. Remove the test albums and images created in steps 3 to 9 so `public/images/` is back to its 9 files.
