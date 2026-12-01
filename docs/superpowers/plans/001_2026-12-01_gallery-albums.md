# Gallery Albums Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Let the gallery group images into albums: create an album, upload into it, view one album at a time, and move an image between albums.

**Architecture:** An album is a folder directly inside `gallery/public/images/`; images at the top of that folder have no album. `server.js` stays a single file but exports a `createServer({ publicDir })` factory so API tests can run it against a temporary folder. The frontend identifies an image by album plus name, adds an album bar that filters the grid, and adds two dialogs (new album, move).

**Tech Stack:** Node 20 (`node:http`, `node:fs`, `node:test`, `node:assert`, global `fetch`), plain HTML/CSS/JS. No dependencies.

**Spec:** `docs/superpowers/specs/001_2026-12-01_gallery-albums.md`

## Global Constraints

- No npm dependencies, no build step. Tests use only `node:test` and `node:assert`.
- No git commands that change anything (`add`, `commit`, `push`, ...). The project `CLAUDE.md` forbids them unless the user asks in that message. This plan has no commit steps.
- `server.js` stays one CommonJS file. `npm start` / `node server.js` must behave exactly as before, including the port fallback.
- Uploads stay raw-body (not multipart), 10 MB limit, SVG refused on upload but listable, deletable and movable.
- All API errors are `{ "error": "message" }` with a matching status code.
- Valid album name: matches `^[A-Za-z0-9_-][A-Za-z0-9._-]{0,49}$`, does not end with `.`, and its part before the first dot is not a Windows device name.
- Albums are one level deep. Directories whose names are not valid album names are ignored everywhere.
- The browser stores nothing new. Only the theme stays in `localStorage`; the selected album resets to `All` on reload.
- The host has little RAM: start at most one gallery server, and stop it when a task is done. Port 3000 is usually taken, so read the URL the server prints.
- All commands run from `e:\sohag\claude\gallery` unless a step says otherwise.

## File Structure

| File | Change | Responsibility |
|---|---|---|
| `gallery/server.js` | modify | HTTP server and JSON API. Gains the factory, album listing, album creation, album-aware upload/delete, and move. |
| `gallery/test/api.test.js` | create | API tests run through `createServer` on port 0 against a temp folder. |
| `gallery/package.json` | modify | Adds the `test` script. |
| `gallery/public/index.html` | modify | Album bar, new-album dialog, move dialog, move buttons, album label in the card template. |
| `gallery/public/style.css` | modify | Styles for the pieces above. |
| `gallery/public/script.js` | modify | Album-aware state, album bar, dialogs, upload target, move. |
| `CLAUDE.md` (repo root) | modify | Gallery section: commands, API table, rules. |

---

### Task 1: Server factory and test harness

Loading `server.js` today starts a server at once, so a test file cannot `require` it. This task makes it loadable and pins the existing behaviour with tests. The refactor comes first here because a test written before it would start a real server on port 3000 and hang.

**Files:**
- Modify: `gallery/server.js`
- Create: `gallery/test/api.test.js`
- Modify: `gallery/package.json`

**Interfaces:**
- Produces: `require('./server.js')` returns `{ createServer }`. `createServer({ publicDir })` returns an `http.Server` that is not listening; `publicDir` defaults to `gallery/public`. Inside `server.js`, every handler takes `ctx = { publicDir, imagesDir }` as its first argument.
- Produces (tests): helpers `call(method, urlPath, { headers, body })` → `{ status, json, headers }`, `upload(name, album, body)`, `exists(...parts)`, and the variables `imagesDir`, `base`, `PNG`.

- [ ] **Step 1: Replace the path constants**

In `gallery/server.js`, replace lines 7-11:

```js
const PORT = process.env.PORT || 3000;
const PUBLIC_DIR = path.join(__dirname, 'public');
const IMAGES_DIR = path.join(PUBLIC_DIR, 'images');
const MAX_UPLOAD_BYTES = 10 * 1024 * 1024;
const MAX_NAME_LENGTH = 100;
```

with:

```js
const DEFAULT_PUBLIC_DIR = path.join(__dirname, 'public');
const MAX_UPLOAD_BYTES = 10 * 1024 * 1024;
const MAX_NAME_LENGTH = 100;
```

Then delete this line (it moves into the factory in Step 3):

```js
fs.mkdirSync(IMAGES_DIR, { recursive: true });
```

- [ ] **Step 2: Thread `ctx` through the handlers**

Make these exact edits in `gallery/server.js`. Nothing else in these functions changes.

`listImages`: signature and the two uses of `IMAGES_DIR`.

```js
async function listImages(ctx, res) {
  const entries = await fs.promises.readdir(ctx.imagesDir, { withFileTypes: true });
```
```js
      const stat = await fs.promises.stat(path.join(ctx.imagesDir, entry.name));
```

`writeUnique`: takes the directory.

```js
async function writeUnique(dir, stem, ext, data) {
  for (let i = 0; i < 10000; i++) {
    const name = (i === 0 ? stem : `${stem}-${i}`) + ext;
    try {
      await fs.promises.writeFile(path.join(dir, name), data, { flag: 'wx' });
```

`uploadImage`: signature and its last three lines.

```js
async function uploadImage(ctx, req, res) {
```
```js
  const name = await writeUnique(ctx.imagesDir, stem, ext, data);
  const stat = await fs.promises.stat(path.join(ctx.imagesDir, name));
  sendJson(res, 201, { image: imageInfo(name, stat) });
```

`deleteImage`: signature and the two uses of `IMAGES_DIR`.

```js
async function deleteImage(ctx, res, encodedName) {
```
```js
  const filePath = path.join(ctx.imagesDir, name);
  if (path.dirname(filePath) !== ctx.imagesDir) {
```

`handleApi`: signature and the three calls.

```js
async function handleApi(ctx, req, res, pathname) {
```
```js
    return listImages(ctx, res);
```
```js
    return uploadImage(ctx, req, res);
```
```js
    return deleteImage(ctx, res, pathname.slice('/api/images/'.length));
```

`serveStatic`: signature and the two lines that use `PUBLIC_DIR`.

```js
async function serveStatic(ctx, req, res, pathname) {
```
```js
  let filePath = path.resolve(ctx.publicDir, '.' + path.sep + decoded);
  if (filePath !== ctx.publicDir && !filePath.startsWith(ctx.publicDir + path.sep)) {
```

`handleRequest`: signature and the two calls.

```js
async function handleRequest(ctx, req, res) {
```
```js
      await handleApi(ctx, req, res, pathname);
```
```js
    await serveStatic(ctx, req, res, pathname);
```

- [ ] **Step 3: Replace the bottom of the file with the factory**

In `gallery/server.js`, delete everything from the line `const server = http.createServer((req, res) => {` to the end of the file, and put this in its place:

```js
function createServer(options) {
  const publicDir = path.resolve((options && options.publicDir) || DEFAULT_PUBLIC_DIR);
  const ctx = { publicDir, imagesDir: path.join(publicDir, 'images') };
  fs.mkdirSync(ctx.imagesDir, { recursive: true });

  const server = http.createServer((req, res) => {
    handleRequest(ctx, req, res).catch((err) => {
      console.error('Unhandled request error:', err);
      try {
        if (res.headersSent) res.destroy();
        else sendJson(res, 500, { error: 'Internal server error.' });
      } catch {
        // Nothing more we can do for this request.
      }
    });
  });

  server.on('clientError', (err, socket) => {
    if (socket.writable) socket.end('HTTP/1.1 400 Bad Request\r\nConnection: close\r\n\r\n');
    else socket.destroy();
  });

  return server;
}

function main() {
  process.on('uncaughtException', (err) => console.error('Uncaught exception:', err));
  process.on('unhandledRejection', (err) => console.error('Unhandled rejection:', err));

  const server = createServer();

  // If the port is busy, try the next ones instead of dying silently.
  let port = Number(process.env.PORT || 3000);
  let attempts = 0;
  server.on('error', (err) => {
    if (err.code === 'EADDRINUSE' && attempts < 20) {
      console.log(`Port ${port} is in use, trying ${port + 1}...`);
      attempts += 1;
      port += 1;
      server.listen(port);
      return;
    }
    console.error('Server failed to start:', err.message);
    process.exit(1);
  });
  server.on('listening', () => {
    console.log(`Gallery running at http://localhost:${port}`);
  });
  server.listen(port);
}

if (require.main === module) main();

module.exports = { createServer };
```

- [ ] **Step 4: Check that nothing still uses the old names**

Run: `grep -n "PUBLIC_DIR\|IMAGES_DIR\|PORT" server.js`

Expected: exactly three lines: the `DEFAULT_PUBLIC_DIR` declaration, its use in `createServer`, and the `process.env.PORT` line in `main`. No bare `PUBLIC_DIR`, `IMAGES_DIR` or `PORT`.

- [ ] **Step 5: Add the test script**

In `gallery/package.json`, replace the `scripts` block with:

```json
  "scripts": {
    "start": "node server.js",
    "test": "node --test"
  }
```

- [ ] **Step 6: Write the tests for today's behaviour**

Create `gallery/test/api.test.js`:

```js
'use strict';

const { test, beforeEach, afterEach } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const { createServer } = require('../server.js');

// The server never looks inside an image, so any bytes will do.
const PNG = Buffer.from('not really a png');

let publicDir;
let imagesDir;
let server;
let base;

function closeServer(target) {
  return new Promise((resolve) => {
    target.close(resolve);
    target.closeAllConnections();
  });
}

beforeEach(async () => {
  publicDir = fs.mkdtempSync(path.join(os.tmpdir(), 'gallery-test-'));
  imagesDir = path.join(publicDir, 'images');

  // fetch() refuses to connect to a fixed list of "bad ports" (5060, 6000,
  // 6665-6669, ...), and the OS can hand out exactly those for port 0. Probe
  // the port once and listen again when fetch will not talk to it.
  let lastError;
  for (let attempt = 0; attempt < 20; attempt++) {
    server = createServer({ publicDir });
    await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
    base = 'http://127.0.0.1:' + server.address().port;
    try {
      await (await fetch(base + '/api/images')).text();
      return;
    } catch (err) {
      lastError = err;
      await closeServer(server);
    }
  }
  throw lastError;
});

afterEach(async () => {
  await closeServer(server);
  // On Windows a file that was just served stays delete-pending for a moment
  // after the response ends, so its folder is briefly "not empty". The async rm
  // retries without blocking the event loop that has to close that file handle.
  await fs.promises.rm(publicDir, { recursive: true, force: true, maxRetries: 10, retryDelay: 50 });
});

// Note: fetch() resolves literal "../" in a URL before sending it, so tests
// that probe path traversal must use the encoded form "..%2F".
async function call(method, urlPath, options) {
  const { headers, body } = options || {};
  const response = await fetch(base + urlPath, { method, headers, body });
  const text = await response.text();
  let json = null;
  try {
    json = JSON.parse(text);
  } catch {
    json = null;
  }
  return { status: response.status, json, headers: response.headers };
}

function upload(name, album, body) {
  const headers = { 'X-Filename': encodeURIComponent(name) };
  if (album) headers['X-Album'] = encodeURIComponent(album);
  return call('POST', '/api/upload', { headers, body: body || PNG });
}

function exists(...parts) {
  return fs.existsSync(path.join(imagesDir, ...parts));
}

/* ------------------------- behaviour before albums ------------------------- */

test('lists nothing in an empty gallery', async () => {
  const res = await call('GET', '/api/images');
  assert.equal(res.status, 200);
  assert.deepEqual(res.json.images, []);
});

test('uploads an image and lists it', async () => {
  const res = await upload('a.png');
  assert.equal(res.status, 201);
  assert.equal(res.json.image.name, 'a.png');
  assert.equal(res.json.image.url, '/images/a.png');
  assert.equal(res.json.image.size, PNG.length);
  assert.ok(exists('a.png'));

  const list = await call('GET', '/api/images');
  assert.deepEqual(list.json.images.map((image) => image.name), ['a.png']);
});

test('gives a colliding upload a numbered name', async () => {
  await upload('a.png');
  const res = await upload('a.png');
  assert.equal(res.status, 201);
  assert.equal(res.json.image.name, 'a-1.png');
  assert.ok(exists('a.png'));
  assert.ok(exists('a-1.png'));
});

test('refuses to upload svg', async () => {
  const res = await upload('a.svg');
  assert.equal(res.status, 400);
  assert.equal(exists('a.svg'), false);
});

test('deletes an image', async () => {
  await upload('a.png');
  const res = await call('DELETE', '/api/images/a.png');
  assert.equal(res.status, 200);
  assert.deepEqual(res.json, { ok: true });
  assert.equal(exists('a.png'), false);

  const again = await call('DELETE', '/api/images/a.png');
  assert.equal(again.status, 404);
});

test('rejects a delete that tries to leave the images folder', async () => {
  fs.writeFileSync(path.join(publicDir, 'keep.png'), PNG);
  const res = await call('DELETE', '/api/images/..%2Fkeep.png');
  assert.equal(res.status, 400);
  assert.ok(fs.existsSync(path.join(publicDir, 'keep.png')));
});

test('serves an uploaded image as a static file', async () => {
  await upload('a.png');
  const response = await fetch(base + '/images/a.png');
  assert.equal(response.status, 200);
  assert.equal(response.headers.get('content-type'), 'image/png');
  assert.deepEqual(Buffer.from(await response.arrayBuffer()), PNG);
});
```

- [ ] **Step 7: Run the tests**

Run: `npm test`

Expected: `# tests 7`, `# pass 7`, `# fail 0`, and the command returns to the prompt (it must not hang).

- [ ] **Step 8: Check that the real server still starts**

Run: `node server.js` and wait for the line `Gallery running at http://localhost:<port>`. In a second shell run `curl -s http://localhost:<port>/api/images` with that port.

Expected: JSON with 9 images (8 `.svg` and 1 `.png`). Stop the server with Ctrl+C.

---

### Task 2: List albums and create them

**Files:**
- Modify: `gallery/server.js`
- Modify: `gallery/test/api.test.js`

**Interfaces:**
- Consumes: `ctx`, `HttpError`, `sendJson`, `readBody`, `RESERVED_NAMES`, `LIST_EXTENSIONS` from `server.js`; `call`, `upload`, `exists`, `imagesDir`, `PNG` from the test file.
- Produces in `server.js`:
  - `isValidAlbumName(name: string): boolean`
  - `cleanAlbumName(raw: string): string` (throws `HttpError(400)`)
  - `albumDir(ctx, album: string | null): string`
  - `imageInfo(album: string | null, name: string, stat): { name, album, url, size, mtime }`
  - `readImagesIn(dir: string, album: string | null): Promise<image[]>`
  - `listAlbumNames(ctx): Promise<string[]>` (valid album folders, sorted)
  - `readBody(req, limit, tooLargeMessage?)`
  - `readJson(req): Promise<object>` (throws `HttpError(400)`)
- Produces over HTTP: `GET /api/images` → `{ images, albums: [{ name, count }] }`; `POST /api/albums`.

- [ ] **Step 1: Write the failing tests**

Append to `gallery/test/api.test.js`:

```js
/* ------------------------------ albums: listing ----------------------------- */

test('marks images outside albums with album null and returns an albums list', async () => {
  await upload('a.png');
  const res = await call('GET', '/api/images');
  assert.equal(res.json.images[0].album, null);
  assert.deepEqual(res.json.albums, []);
});

test('lists images inside album folders', async () => {
  fs.mkdirSync(path.join(imagesDir, 'trip'));
  fs.mkdirSync(path.join(imagesDir, 'empty'));
  fs.writeFileSync(path.join(imagesDir, 'trip', 'b.png'), PNG);
  await upload('a.png');

  const res = await call('GET', '/api/images');
  assert.deepEqual(res.json.albums, [
    { name: 'empty', count: 0 },
    { name: 'trip', count: 1 },
  ]);
  const inTrip = res.json.images.find((image) => image.name === 'b.png');
  assert.equal(inTrip.album, 'trip');
  assert.equal(inTrip.url, '/images/trip/b.png');
  assert.equal(res.json.images.length, 2);
});

test('ignores folders that are not valid albums', async () => {
  fs.mkdirSync(path.join(imagesDir, 'My Trip'));
  fs.writeFileSync(path.join(imagesDir, 'My Trip', 'x.png'), PNG);
  fs.mkdirSync(path.join(imagesDir, '.hidden'));
  fs.writeFileSync(path.join(imagesDir, '.hidden', 'y.png'), PNG);
  fs.mkdirSync(path.join(imagesDir, 'trip', 'nested'), { recursive: true });
  fs.writeFileSync(path.join(imagesDir, 'trip', 'nested', 'z.png'), PNG);

  const res = await call('GET', '/api/images');
  assert.deepEqual(res.json.albums, [{ name: 'trip', count: 0 }]);
  assert.deepEqual(res.json.images, []);
});

/* ------------------------------ albums: creating ---------------------------- */

function createAlbum(name) {
  return call('POST', '/api/albums', { body: JSON.stringify({ name }) });
}

test('creates an album with a cleaned-up name', async () => {
  const res = await createAlbum('  My Trip  ');
  assert.equal(res.status, 201);
  assert.deepEqual(res.json, { album: { name: 'My-Trip', count: 0 } });
  assert.ok(fs.statSync(path.join(imagesDir, 'My-Trip')).isDirectory());

  const device = await createAlbum('con');
  assert.equal(device.json.album.name, 'album-con');

  const long = await createAlbum('x'.repeat(80));
  assert.equal(long.json.album.name, 'x'.repeat(50));

  const dots = await createAlbum('..2026.');
  assert.equal(dots.json.album.name, '2026');
});

test('refuses to create an album twice', async () => {
  await createAlbum('trip');
  const res = await createAlbum('trip');
  assert.equal(res.status, 409);
  assert.equal(res.json.error, 'Album already exists.');
});

test('rejects bad album requests', async () => {
  const notJson = await call('POST', '/api/albums', { body: 'trip' });
  assert.equal(notJson.status, 400);

  const notString = await call('POST', '/api/albums', { body: JSON.stringify({ name: 5 }) });
  assert.equal(notString.status, 400);

  const empty = await createAlbum(' ... ');
  assert.equal(empty.status, 400);
  assert.equal(empty.json.error, 'Album name is empty.');

  const wrongMethod = await call('GET', '/api/albums');
  assert.equal(wrongMethod.status, 405);
  assert.equal(wrongMethod.headers.get('allow'), 'POST');
});
```

- [ ] **Step 2: Run the tests to see them fail**

Run: `npm test`

Expected: `# pass 7`, `# fail 6`. The six new tests fail (`album` is `undefined`, `albums` is `undefined`, `/api/albums` answers 404).

- [ ] **Step 3: Add the album constants**

In `gallery/server.js`, directly under the `MAX_NAME_LENGTH` line add:

```js
const MAX_JSON_BYTES = 1024;
const MAX_ALBUM_LENGTH = 50;
const ALBUM_NAME = /^[A-Za-z0-9_-][A-Za-z0-9._-]{0,49}$/;
```

- [ ] **Step 4: Replace `imageInfo` and add the album helpers**

In `gallery/server.js`, replace the whole `imageInfo` function with:

```js
function imageInfo(album, name, stat) {
  const prefix = album === null ? '' : encodeURIComponent(album) + '/';
  return {
    name,
    album,
    url: '/images/' + prefix + encodeURIComponent(name),
    size: stat.size,
    mtime: Math.round(stat.mtimeMs),
  };
}

/* -------------------------------- Albums -------------------------------- */

// An album is a directory directly inside images/ whose name passes this check.
function isValidAlbumName(name) {
  return ALBUM_NAME.test(name) && !name.endsWith('.') && !RESERVED_NAMES.test(name.split('.')[0]);
}

// Turns a requested album name into a valid one, or throws HttpError(400).
function cleanAlbumName(raw) {
  let name = raw.trim().replace(/[^A-Za-z0-9._-]/g, '-').replace(/^\.+|\.+$/g, '');
  if (RESERVED_NAMES.test(name.split('.')[0])) name = 'album-' + name;
  name = name.slice(0, MAX_ALBUM_LENGTH).replace(/\.+$/, '');
  if (!name) throw new HttpError(400, 'Album name is empty.');
  return name;
}

// The directory holding an album's images; null means "no album".
function albumDir(ctx, album) {
  return album === null ? ctx.imagesDir : path.join(ctx.imagesDir, album);
}

async function listAlbumNames(ctx) {
  const entries = await fs.promises.readdir(ctx.imagesDir, { withFileTypes: true });
  return entries
    .filter((entry) => entry.isDirectory() && isValidAlbumName(entry.name))
    .map((entry) => entry.name)
    .sort((a, b) => a.localeCompare(b));
}
```

- [ ] **Step 5: Replace `listImages`**

In `gallery/server.js`, replace the whole `listImages` function with:

```js
// The listable image files directly inside one directory.
async function readImagesIn(dir, album) {
  const entries = await fs.promises.readdir(dir, { withFileTypes: true });
  const images = [];
  for (const entry of entries) {
    if (!entry.isFile() || entry.name.startsWith('.')) continue;
    if (!LIST_EXTENSIONS.has(path.extname(entry.name).toLowerCase())) continue;
    try {
      const stat = await fs.promises.stat(path.join(dir, entry.name));
      images.push(imageInfo(album, entry.name, stat));
    } catch {
      // File vanished between readdir and stat; skip it.
    }
  }
  return images;
}

async function listImages(ctx, res) {
  const images = await readImagesIn(ctx.imagesDir, null);
  const albums = [];
  for (const name of await listAlbumNames(ctx)) {
    let inAlbum;
    try {
      inAlbum = await readImagesIn(albumDir(ctx, name), name);
    } catch (err) {
      if (err.code === 'ENOENT') continue; // album removed while listing
      throw err;
    }
    albums.push({ name, count: inAlbum.length });
    images.push(...inAlbum);
  }
  images.sort((a, b) => b.mtime - a.mtime || a.name.localeCompare(b.name));
  sendJson(res, 200, { images, albums });
}
```

- [ ] **Step 6: Keep `uploadImage` compiling**

In `uploadImage`, change the last line to pass `null` as the album (Task 3 replaces this function):

```js
  sendJson(res, 201, { image: imageInfo(null, name, stat) });
```

- [ ] **Step 7: Let `readBody` carry its own "too large" message, and add `readJson`**

In `gallery/server.js`, change the `readBody` signature and both places that build the 413 error:

```js
function readBody(req, limit, tooLargeMessage = 'File is too large. Maximum size is 10 MB.') {
  return new Promise((resolve, reject) => {
    const declared = Number(req.headers['content-length']);
    if (Number.isFinite(declared) && declared > limit) {
      reject(new HttpError(413, tooLargeMessage));
      return;
    }
```
```js
        finish(new HttpError(413, tooLargeMessage));
```

Directly after the end of `readBody`, add:

```js
// Reads a small JSON object body, or throws HttpError(400).
async function readJson(req) {
  const data = await readBody(req, MAX_JSON_BYTES, 'Request body is too large.');
  let body;
  try {
    body = JSON.parse(data.toString('utf8'));
  } catch {
    throw new HttpError(400, 'Body must be JSON.');
  }
  if (body === null || typeof body !== 'object' || Array.isArray(body)) {
    throw new HttpError(400, 'Body must be a JSON object.');
  }
  return body;
}
```

- [ ] **Step 8: Add `createAlbum` and its route**

In `gallery/server.js`, directly above `async function handleApi`, add:

```js
async function createAlbum(ctx, req, res) {
  const body = await readJson(req);
  if (typeof body.name !== 'string') {
    throw new HttpError(400, 'Body must be { name: string }.');
  }
  const name = cleanAlbumName(body.name);
  try {
    // Not recursive, so an existing directory is an error instead of a no-op.
    await fs.promises.mkdir(albumDir(ctx, name));
  } catch (err) {
    if (err.code === 'EEXIST') throw new HttpError(409, 'Album already exists.');
    throw err;
  }
  sendJson(res, 201, { album: { name, count: 0 } });
}
```

In `handleApi`, directly above the `if (pathname === '/api/upload') {` block, add:

```js
  if (pathname === '/api/albums') {
    if (method !== 'POST') {
      res.setHeader('Allow', 'POST');
      throw new HttpError(405, 'Method not allowed. Use POST.');
    }
    return createAlbum(ctx, req, res);
  }

```

- [ ] **Step 9: Run the tests**

Run: `npm test`

Expected: `# tests 13`, `# pass 13`, `# fail 0`.

---

### Task 3: Upload into an album and delete inside one

**Files:**
- Modify: `gallery/server.js`
- Modify: `gallery/test/api.test.js`

**Interfaces:**
- Consumes: `isValidAlbumName`, `albumDir`, `listAlbumNames`, `imageInfo`, `writeUnique(dir, stem, ext, data)`, `readBody`, `sanitizeFilename` from `server.js`; `createAlbum(name)` helper from the test file.
- Produces in `server.js`:
  - `isPlainName(name: string): boolean`
  - `requireAlbum(ctx, name: string): Promise<string>` (throws `HttpError(400)` "Invalid album name." or `HttpError(404)` "Album not found.")
  - `parseImagePath(rest: string): { album: string | null, name: string }`
  - `resolveImage(ctx, rest: string): Promise<{ album, name, filePath }>`
- Produces over HTTP: `X-Album` header on `POST /api/upload`; `DELETE /api/images/<album>/<name>`.

- [ ] **Step 1: Write the failing tests**

Append to `gallery/test/api.test.js`:

```js
/* --------------------------- albums: upload + delete ------------------------ */

test('uploads into an album', async () => {
  await createAlbum('trip');
  const res = await upload('a.png', 'trip');
  assert.equal(res.status, 201);
  assert.equal(res.json.image.album, 'trip');
  assert.equal(res.json.image.url, '/images/trip/a.png');
  assert.ok(exists('trip', 'a.png'));
  assert.equal(exists('a.png'), false);

  const file = await fetch(base + '/images/trip/a.png');
  assert.equal(file.status, 200);
});

test('refuses to upload into a missing or invalid album', async () => {
  const missing = await upload('a.png', 'nope');
  assert.equal(missing.status, 404);
  assert.equal(missing.json.error, 'Album not found.');

  const invalid = await upload('a.png', '../x');
  assert.equal(invalid.status, 400);
  assert.equal(invalid.json.error, 'Invalid album name.');

  assert.equal(exists('a.png'), false);
});

test('deletes an image inside an album', async () => {
  await createAlbum('trip');
  await upload('a.png', 'trip');
  const res = await call('DELETE', '/api/images/trip/a.png');
  assert.equal(res.status, 200);
  assert.deepEqual(res.json, { ok: true });
  assert.equal(exists('trip', 'a.png'), false);
  assert.ok(exists('trip'), 'the album folder stays');
});

test('rejects bad album image paths', async () => {
  await createAlbum('trip');
  await upload('a.png');
  await upload('a.png', 'trip');

  const missingAlbum = await call('DELETE', '/api/images/nope/a.png');
  assert.equal(missingAlbum.status, 404);

  const escape = await call('DELETE', '/api/images/trip/..%2Fa.png');
  assert.equal(escape.status, 400);

  const tooDeep = await call('DELETE', '/api/images/trip/more/a.png');
  assert.equal(tooDeep.status, 400);

  assert.ok(exists('a.png'));
  assert.ok(exists('trip', 'a.png'));
});

test('keeps same-named images in different albums apart', async () => {
  await createAlbum('trip');
  await upload('a.png');
  const res = await upload('a.png', 'trip');
  assert.equal(res.json.image.name, 'a.png', 'no suffix: the album has no a.png yet');

  await call('DELETE', '/api/images/a.png');
  assert.equal(exists('a.png'), false);
  assert.ok(exists('trip', 'a.png'));
});
```

- [ ] **Step 2: Run the tests to see them fail**

Run: `npm test`

Expected: `# pass 13`, `# fail 5`. The five new tests fail (the upload lands outside the album, and a path with an album answers 400).

- [ ] **Step 3: Add the lookup helpers**

In `gallery/server.js`, directly after the `listAlbumNames` function, add:

```js
// Checks a client-supplied album name against the albums on disk.
async function requireAlbum(ctx, name) {
  if (!isValidAlbumName(name)) throw new HttpError(400, 'Invalid album name.');
  // Compared against the directory listing so the match is exact even on a
  // case-insensitive filesystem.
  if (!(await listAlbumNames(ctx)).includes(name)) throw new HttpError(404, 'Album not found.');
  return name;
}

function isPlainName(name) {
  return (
    name.length > 0 &&
    !/[\\/:\0]/.test(name) &&
    name !== '.' &&
    name !== '..' &&
    name === path.basename(name)
  );
}

// "<name>" or "<album>/<name>", each part URI-encoded, as it appears after /api/images/.
function parseImagePath(rest) {
  const parts = rest.split('/');
  if (parts.length > 2) throw new HttpError(400, 'Invalid image name.');
  let decoded;
  try {
    decoded = parts.map((part) => decodeURIComponent(part));
  } catch {
    throw new HttpError(400, 'Image name is not valid URI encoding.');
  }
  const name = decoded[decoded.length - 1];
  const album = decoded.length === 2 ? decoded[0] : null;
  if (!isPlainName(name) || !LIST_EXTENSIONS.has(path.extname(name).toLowerCase())) {
    throw new HttpError(400, 'Invalid image name.');
  }
  return { album, name };
}

// Resolves an image path from the URL to a file path inside images/.
async function resolveImage(ctx, rest) {
  const { album, name } = parseImagePath(rest);
  if (album !== null) await requireAlbum(ctx, album);
  const dir = albumDir(ctx, album);
  const filePath = path.join(dir, name);
  if (path.dirname(filePath) !== dir) throw new HttpError(400, 'Invalid image name.');
  return { album, name, filePath };
}
```

- [ ] **Step 4: Replace `uploadImage`**

In `gallery/server.js`, replace the whole `uploadImage` function with:

```js
// The album named by the X-Album header, or null when the header is absent.
async function uploadTarget(ctx, req) {
  const header = req.headers['x-album'];
  if (typeof header !== 'string' || !header.trim()) return null;
  let album;
  try {
    album = decodeURIComponent(header.trim());
  } catch {
    throw new HttpError(400, 'X-Album header is not valid URI encoding.');
  }
  return requireAlbum(ctx, album);
}

async function uploadImage(ctx, req, res) {
  const header = req.headers['x-filename'];
  if (typeof header !== 'string' || !header.trim()) {
    throw new HttpError(400, 'Missing X-Filename header.');
  }
  let original;
  try {
    original = decodeURIComponent(header);
  } catch {
    throw new HttpError(400, 'X-Filename header is not valid URI encoding.');
  }
  const { stem, ext } = sanitizeFilename(original);
  const album = await uploadTarget(ctx, req);

  const data = await readBody(req, MAX_UPLOAD_BYTES);
  if (data.length === 0) {
    throw new HttpError(400, 'Upload is empty.');
  }

  const dir = albumDir(ctx, album);
  const name = await writeUnique(dir, stem, ext, data);
  const stat = await fs.promises.stat(path.join(dir, name));
  sendJson(res, 201, { image: imageInfo(album, name, stat) });
}
```

- [ ] **Step 5: Replace `deleteImage`**

In `gallery/server.js`, replace the whole `deleteImage` function with:

```js
async function deleteImage(ctx, res, rest) {
  const { filePath } = await resolveImage(ctx, rest);
  try {
    const stat = await fs.promises.lstat(filePath);
    if (!stat.isFile()) throw new HttpError(404, 'Image not found.');
    await fs.promises.unlink(filePath);
  } catch (err) {
    if (err.code === 'ENOENT') throw new HttpError(404, 'Image not found.');
    throw err;
  }
  sendJson(res, 200, { ok: true });
}
```

The call in `handleApi` already passes `pathname.slice('/api/images/'.length)`, which is the `rest` this function expects, so `handleApi` does not change in this task.

- [ ] **Step 6: Run the tests**

Run: `npm test`

Expected: `# tests 18`, `# pass 18`, `# fail 0`.

---

### Task 4: Move an image

**Files:**
- Modify: `gallery/server.js`
- Modify: `gallery/test/api.test.js`

**Interfaces:**
- Consumes: `resolveImage`, `requireAlbum`, `albumDir`, `imageInfo`, `readJson` from `server.js`; `createAlbum`, `upload`, `exists`, `call` from the test file.
- Produces over HTTP: `PATCH /api/images/<name>` and `PATCH /api/images/<album>/<name>` with body `{ "album": string | null }` → `200 { image }`. Wrong method on `/api/images/...` → `405` with `Allow: DELETE, PATCH`.

- [ ] **Step 1: Write the failing tests**

Append to `gallery/test/api.test.js`:

```js
/* -------------------------------- albums: move ------------------------------ */

function move(from, album) {
  return call('PATCH', '/api/images/' + from, { body: JSON.stringify({ album }) });
}

test('moves an image into an album and keeps its modified time', async () => {
  await createAlbum('trip');
  await upload('a.png');
  const old = new Date('2020-01-02T03:04:05Z');
  fs.utimesSync(path.join(imagesDir, 'a.png'), old, old);

  const res = await move('a.png', 'trip');
  assert.equal(res.status, 200);
  assert.equal(res.json.image.name, 'a.png');
  assert.equal(res.json.image.album, 'trip');
  assert.equal(res.json.image.url, '/images/trip/a.png');
  assert.equal(res.json.image.mtime, old.getTime());
  assert.equal(exists('a.png'), false);
  assert.ok(exists('trip', 'a.png'));
});

test('moves an image out of an album and between albums', async () => {
  await createAlbum('trip');
  await createAlbum('work');
  await upload('a.png', 'trip');

  const across = await move('trip/a.png', 'work');
  assert.equal(across.json.image.album, 'work');
  assert.ok(exists('work', 'a.png'));
  assert.equal(exists('trip', 'a.png'), false);

  const out = await move('work/a.png', null);
  assert.equal(out.status, 200);
  assert.equal(out.json.image.album, null);
  assert.equal(out.json.image.url, '/images/a.png');
  assert.ok(exists('a.png'));
  assert.equal(exists('work', 'a.png'), false);
});

test('never overwrites when moving', async () => {
  await createAlbum('trip');
  await upload('a.png', null, Buffer.from('outside'));
  await upload('a.png', 'trip', Buffer.from('inside'));

  const res = await move('a.png', 'trip');
  assert.equal(res.status, 200);
  assert.equal(res.json.image.name, 'a-1.png');
  assert.equal(fs.readFileSync(path.join(imagesDir, 'trip', 'a.png'), 'utf8'), 'inside');
  assert.equal(fs.readFileSync(path.join(imagesDir, 'trip', 'a-1.png'), 'utf8'), 'outside');
  assert.equal(exists('a.png'), false);
});

test('does nothing when the image is already in the target album', async () => {
  await createAlbum('trip');
  await upload('a.png', 'trip');
  await upload('b.png');

  const same = await move('trip/a.png', 'trip');
  assert.equal(same.status, 200);
  assert.equal(same.json.image.name, 'a.png');
  assert.equal(same.json.image.album, 'trip');
  assert.deepEqual(fs.readdirSync(path.join(imagesDir, 'trip')), ['a.png']);

  const sameNone = await move('b.png', null);
  assert.equal(sameNone.status, 200);
  assert.equal(sameNone.json.image.album, null);
  assert.ok(exists('b.png'));
});

test('answers 404 for a missing image or album', async () => {
  await createAlbum('trip');
  await upload('a.png');

  const noImage = await move('ghost.png', 'trip');
  assert.equal(noImage.status, 404);
  assert.equal(noImage.json.error, 'Image not found.');

  const noTarget = await move('a.png', 'nope');
  assert.equal(noTarget.status, 404);
  assert.equal(noTarget.json.error, 'Album not found.');

  const noSource = await move('nope/a.png', 'trip');
  assert.equal(noSource.status, 404);

  assert.ok(exists('a.png'));
});

test('rejects a bad move body', async () => {
  await upload('a.png');
  const expected = 'Body must be { album: string | null }.';

  const missing = await call('PATCH', '/api/images/a.png', { body: '{}' });
  assert.equal(missing.status, 400);
  assert.equal(missing.json.error, expected);

  const number = await call('PATCH', '/api/images/a.png', { body: '{"album":5}' });
  assert.equal(number.status, 400);
  assert.equal(number.json.error, expected);

  const notJson = await call('PATCH', '/api/images/a.png', { body: 'trip' });
  assert.equal(notJson.status, 400);

  assert.ok(exists('a.png'));
});

test('moves svg and rejects other methods', async () => {
  await createAlbum('trip');
  fs.writeFileSync(path.join(imagesDir, 'art.svg'), '<svg xmlns="http://www.w3.org/2000/svg"/>');

  const res = await move('art.svg', 'trip');
  assert.equal(res.status, 200);
  assert.ok(exists('trip', 'art.svg'));

  const wrongMethod = await call('GET', '/api/images/trip/art.svg');
  assert.equal(wrongMethod.status, 405);
  assert.equal(wrongMethod.headers.get('allow'), 'DELETE, PATCH');
});
```

- [ ] **Step 2: Run the tests to see them fail**

Run: `npm test`

Expected: `# pass 18`, `# fail 7`. Every `PATCH` answers 405 today.

- [ ] **Step 3: Turn `writeUnique` into `createUnique`, and add `moveImage`**

Upload and move both need "first free name, never overwrite". Keep that loop in one place. In `gallery/server.js`, replace the whole `writeUnique` function (and its comment) with:

```js
// Creates a file in dir under the first free name: stem.ext, stem-1.ext, stem-2.ext, ...
// `create(filePath)` must fail with EEXIST when the file already exists, so the
// existence check and the create are a single atomic step.
async function createUnique(dir, stem, ext, create) {
  for (let i = 0; i < 10000; i++) {
    const name = (i === 0 ? stem : `${stem}-${i}`) + ext;
    try {
      await create(path.join(dir, name));
      return name;
    } catch (err) {
      if (err.code !== 'EEXIST') throw err;
    }
  }
  throw new HttpError(500, 'Could not find a free filename.');
}
```

In `uploadImage`, replace `const name = await writeUnique(dir, stem, ext, data);` with:

```js
  const name = await createUnique(dir, stem, ext, (filePath) =>
    fs.promises.writeFile(filePath, data, { flag: 'wx' })
  );
```

Then, directly above `async function createAlbum`, add:

```js
async function moveImage(ctx, req, res, rest) {
  const source = await resolveImage(ctx, rest);
  const body = await readJson(req);
  if (!('album' in body) || (body.album !== null && typeof body.album !== 'string')) {
    throw new HttpError(400, 'Body must be { album: string | null }.');
  }
  const target = body.album === null ? null : await requireAlbum(ctx, body.album);

  let stat;
  try {
    stat = await fs.promises.lstat(source.filePath);
    if (!stat.isFile()) throw new HttpError(404, 'Image not found.');
  } catch (err) {
    if (err.code === 'ENOENT') throw new HttpError(404, 'Image not found.');
    throw err;
  }

  if (target === source.album) {
    sendJson(res, 200, { image: imageInfo(source.album, source.name, stat) });
    return;
  }

  // Copy, restore the modified time, then remove the original. A plain rename
  // would overwrite an existing file in the target on some platforms.
  const ext = path.extname(source.name);
  const stem = source.name.slice(0, source.name.length - ext.length);
  const targetDir = albumDir(ctx, target);
  const name = await createUnique(targetDir, stem, ext, (filePath) =>
    fs.promises.copyFile(source.filePath, filePath, fs.constants.COPYFILE_EXCL)
  );
  const targetPath = path.join(targetDir, name);
  try {
    await fs.promises.utimes(targetPath, stat.atime, stat.mtime);
    await fs.promises.unlink(source.filePath);
  } catch (err) {
    await fs.promises.unlink(targetPath).catch(() => {});
    throw err;
  }

  const moved = await fs.promises.stat(targetPath);
  sendJson(res, 200, { image: imageInfo(target, name, moved) });
}
```

- [ ] **Step 4: Route `PATCH`**

In `handleApi`, replace this block:

```js
  if (pathname.startsWith('/api/images/')) {
    if (method !== 'DELETE') {
      res.setHeader('Allow', 'DELETE');
      throw new HttpError(405, 'Method not allowed. Use DELETE.');
    }
    return deleteImage(ctx, res, pathname.slice('/api/images/'.length));
  }
```

with:

```js
  if (pathname.startsWith('/api/images/')) {
    const rest = pathname.slice('/api/images/'.length);
    if (method === 'DELETE') return deleteImage(ctx, res, rest);
    if (method === 'PATCH') return moveImage(ctx, req, res, rest);
    res.setHeader('Allow', 'DELETE, PATCH');
    throw new HttpError(405, 'Method not allowed. Use DELETE or PATCH.');
  }
```

- [ ] **Step 5: Run the tests**

Run: `npm test`

Expected: `# tests 25`, `# pass 25`, `# fail 0`.

---

### Task 5: Frontend album bar, new-album dialog, upload into the selected album

The frontend has no automated tests. This task ends with a manual check in the browser.

An image used to be identified by its `name`. Two albums can now hold the same name, so the identity becomes a **key**: `album + '/' + name`, with an empty album part when there is none (`'/a.png'`, `'trip/a.png'`). Neither part can contain `/`.

**Files:**
- Modify: `gallery/public/index.html`
- Modify: `gallery/public/style.css`
- Modify: `gallery/public/script.js`

**Interfaces:**
- Consumes: `GET /api/images` → `{ images: [{ name, album, url, size, mtime }], albums: [{ name, count }] }`; `POST /api/albums`; `X-Album` on `POST /api/upload`; `DELETE /api/images/<album>/<name>`.
- Produces in `script.js` (used by Task 6):
  - `imageKey(image): string`
  - `imageApiPath(image): string`
  - `normalizeImage(raw): image | null`
  - `findImage(key): image | null`
  - `inScope(image): boolean`
  - `albumNames(): string[]`
  - `state.filter = { kind: 'all' | 'none' | 'album', album: string | null }`
  - `cards: Map<key, element>`, `card.dataset.key`, `lightbox.key`
  - `updateModalState()`, `trapTab(event, container)`, `render()`, `toast(message, type)`
- Produces in `index.html`: `#album-bar`, `#album-list`, `#album-new`, `#empty-title`, `.card-album`, `#album-dialog` and its children.

- [ ] **Step 1: Add the album bar markup**

In `gallery/public/index.html`, inside `<header class="site-header">`, directly after the closing `</div>` of `<div class="header-inner">` (the line before `</header>`), add:

```html
      <nav id="album-bar" class="album-bar" aria-label="Albums" hidden>
        <div id="album-list" class="album-list"></div>
        <button id="album-new" class="album-chip album-new" type="button">+ New album</button>
      </nav>
```

- [ ] **Step 2: Give the empty-state title an id**

In `gallery/public/index.html`, replace:

```html
        <h2 class="state-title">No images yet — upload some</h2>
```

with:

```html
        <h2 id="empty-title" class="state-title">No images yet — upload some</h2>
```

- [ ] **Step 3: Add the album label to the card template**

In `gallery/public/index.html`, inside `<template id="card-template">`, directly after the closing `</button>` of `<button type="button" class="card-open">`, add:

```html
      <span class="card-album"></span>
```

- [ ] **Step 4: Add the new-album dialog**

In `gallery/public/index.html`, directly above the line `<!-- Toasts -->`, add:

```html
  <!-- New album dialog -->
  <div id="album-dialog" class="confirm" role="dialog" aria-modal="true" aria-labelledby="album-dialog-title" hidden>
    <form id="album-form" class="confirm-panel" novalidate>
      <h2 id="album-dialog-title" class="confirm-title">New album</h2>
      <label class="visually-hidden" for="album-name">Album name</label>
      <input id="album-name" class="text-input" type="text" maxlength="50" placeholder="Album name" autocomplete="off" spellcheck="false">
      <p id="album-error" class="dialog-error" role="alert" hidden></p>
      <div class="confirm-actions">
        <button id="album-cancel" class="btn" type="button">Cancel</button>
        <button id="album-create" class="btn btn-primary" type="submit">Create</button>
      </div>
    </form>
  </div>

```

- [ ] **Step 5: Add the styles**

In `gallery/public/style.css`, directly above the comment block that starts the `Small screens` section (the line `/* --------------------------------------------------------------------------` followed by `   Small screens`), add:

```css
/* --------------------------------------------------------------------------
   Albums
   -------------------------------------------------------------------------- */

.album-bar {
  display: flex;
  align-items: center;
  gap: var(--space-2);
  max-width: 1800px;
  margin: 0 auto;
  padding: 0 var(--space-5) var(--space-3);
}

.album-list {
  display: flex;
  gap: var(--space-2);
  min-width: 0;
  padding: 3px; /* room for the focus ring inside the scroll area */
  overflow-x: auto;
  scrollbar-width: thin;
}

.album-chip {
  display: inline-flex;
  align-items: center;
  gap: var(--space-2);
  flex: none;
  height: 2rem;
  padding: 0 0.8rem;
  border: 1px solid var(--border);
  border-radius: 999px;
  background: var(--surface);
  font-size: 0.875rem;
  font-weight: 600;
  white-space: nowrap;
  cursor: pointer;
  transition: background-color var(--fast) var(--ease), border-color var(--fast) var(--ease),
    color var(--fast) var(--ease);
}

.album-chip:hover {
  background: var(--surface-2);
}

.album-chip[aria-pressed="true"] {
  border-color: var(--accent);
  background: var(--accent-soft);
  color: var(--accent);
}

.album-chip-count {
  color: var(--muted);
  font-size: 0.75rem;
  font-weight: 500;
  font-variant-numeric: tabular-nums;
}

.album-chip[aria-pressed="true"] .album-chip-count {
  color: inherit;
}

.album-new {
  border-style: dashed;
  color: var(--muted);
}

.card-album {
  position: absolute;
  top: var(--space-2);
  left: var(--space-2);
  display: none;
  max-width: calc(100% - 6.5rem); /* leaves room for the two round buttons */
  padding: 0.15rem 0.6rem;
  border-radius: 999px;
  background: rgba(12, 9, 6, 0.6);
  color: #fff;
  font-size: 0.75rem;
  font-weight: 600;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  pointer-events: none;
  -webkit-backdrop-filter: blur(6px);
  backdrop-filter: blur(6px);
}

/* Album labels only make sense when several albums are mixed together. */
.grid.show-albums .card-album:not(:empty) {
  display: block;
}

.text-input {
  width: 100%;
  height: var(--control-h);
  margin-top: var(--space-4);
  padding: 0 0.9rem;
  border: 1px solid var(--border);
  border-radius: var(--radius-sm);
  background: var(--bg);
  color: inherit;
  font: inherit;
}

.text-input:focus-visible {
  outline: none;
  border-color: var(--ring);
  box-shadow: 0 0 0 3px var(--accent-soft), 0 0 0 1px var(--ring);
}

.dialog-error {
  margin-top: var(--space-2);
  color: var(--danger);
  font-size: 0.875rem;
  overflow-wrap: anywhere;
}

@media (max-width: 640px) {
  .album-bar {
    padding-left: var(--space-4);
    padding-right: var(--space-4);
  }
}

```

- [ ] **Step 6: `script.js` constants, elements and state**

In `gallery/public/script.js`, directly after the `NETWORK_MESSAGE` line, add:

```js
  const EMPTY_TITLES = {
    all: 'No images yet — upload some',
    none: 'No images outside albums',
    album: 'This album is empty.',
  };
```

In the `els` object, directly after the `toastTemplate: $('toast-template'),` line, add:

```js
    albumBar: $('album-bar'),
    albumList: $('album-list'),
    albumNew: $('album-new'),
    emptyTitle: $('empty-title'),
    albumDialog: $('album-dialog'),
    albumForm: $('album-form'),
    albumName: $('album-name'),
    albumError: $('album-error'),
    albumCancel: $('album-cancel'),
    albumCreate: $('album-create'),
```

Replace the `state` object, the `cards` line and the `lightbox` line with:

```js
  const state = {
    status: 'loading', // 'loading' | 'ready' | 'error'
    images: [],
    albums: [], // album names known from the server, including empty albums
    filter: { kind: 'all', album: null }, // kind: 'all' | 'none' | 'album'
    view: [], // filtered + sorted list currently shown
    query: '',
    sort: 'newest',
  };

  const cards = new Map(); // image key -> card element

  const lightbox = { open: false, key: null, opener: null };
```

Directly after the `let dragDepth = 0;` line, add:

```js
  let albumDialogOpener = null;
```

- [ ] **Step 7: `script.js` helpers**

In `gallery/public/script.js`, directly after the `compareNames` function, add:

```js
  function compareText(a, b) {
    return a.localeCompare(b, undefined, { numeric: true, sensitivity: 'base' });
  }

  /** An image is identified by album + name; neither part can contain "/". */
  function imageKey(image) {
    return (image.album === null ? '' : image.album) + '/' + image.name;
  }

  function imageApiPath(image) {
    const album = image.album === null ? '' : encodeURIComponent(image.album) + '/';
    return '/api/images/' + album + encodeURIComponent(image.name);
  }

  /** Returns a clean image object, or null when the server sent something unusable. */
  function normalizeImage(image) {
    if (!image || typeof image.name !== 'string' || typeof image.url !== 'string') return null;
    return {
      name: image.name,
      album: typeof image.album === 'string' ? image.album : null,
      url: image.url,
      size: image.size,
      mtime: image.mtime,
    };
  }
```

- [ ] **Step 8: `script.js` rendering**

In `gallery/public/script.js`, replace everything from `function findImage(name) {` through the end of `function getCard(image) { ... }` with:

```js
  function findImage(key) {
    return state.images.find((image) => imageKey(image) === key) || null;
  }

  /** Whether an image belongs to the entry selected in the album bar. */
  function inScope(image) {
    if (state.filter.kind === 'none') return image.album === null;
    if (state.filter.kind === 'album') return image.album === state.filter.album;
    return true;
  }

  /** Every album name: the ones the server listed plus any seen on an image. */
  function albumNames() {
    const names = new Set(state.albums);
    state.images.forEach((image) => {
      if (image.album !== null) names.add(image.album);
    });
    return Array.from(names).sort(compareText);
  }

  /** The album new uploads go to, or null for "no album". */
  function uploadAlbum() {
    return state.filter.kind === 'album' ? state.filter.album : null;
  }

  function computeView() {
    const query = state.query.trim().toLowerCase();
    const list = state.images.filter(
      (image) => inScope(image) && (!query || image.name.toLowerCase().includes(query))
    );
    list.sort(SORTS[state.sort] || SORTS.newest);
    return list;
  }

  function createCard(image) {
    const card = els.cardTemplate.content.firstElementChild.cloneNode(true);
    const pretty = prettifyName(image.name);
    const openBtn = card.querySelector('.card-open');
    const img = card.querySelector('.card-img');

    card.dataset.key = imageKey(image);
    openBtn.setAttribute('aria-label', 'Open ' + image.name);
    card.querySelector('.card-album').textContent = image.album === null ? '' : image.album;
    card.querySelector('.card-name').textContent = image.name;
    card.querySelector('.card-size').textContent = formatSize(image.size);
    card.querySelector('.card-delete').setAttribute('aria-label', 'Delete ' + image.name);

    img.addEventListener('load', () => {
      card.classList.remove('is-broken');
      card.classList.add('is-loaded');
    });
    img.addEventListener('error', () => card.classList.add('is-broken'));
    img.alt = pretty;
    img.src = image.url;

    return card;
  }

  function getCard(image) {
    const key = imageKey(image);
    let card = cards.get(key);
    if (!card) {
      card = createCard(image);
      cards.set(key, card);
    }
    return card;
  }

  function renderAlbumBar() {
    const counts = new Map(albumNames().map((name) => [name, 0]));
    let outside = 0;
    state.images.forEach((image) => {
      if (image.album === null) outside += 1;
      else counts.set(image.album, counts.get(image.album) + 1);
    });

    const entries = [
      { kind: 'all', album: '', label: 'All', count: state.images.length },
      { kind: 'none', album: '', label: 'No album', count: outside },
    ];
    counts.forEach((count, name) => entries.push({ kind: 'album', album: name, label: name, count }));

    // The chips are rebuilt on every render; put focus back where it was.
    const active = document.activeElement;
    const focusedId = active && els.albumList.contains(active) ? active.dataset.id : null;

    els.albumList.textContent = '';
    entries.forEach((entry) => {
      const chip = document.createElement('button');
      chip.type = 'button';
      chip.className = 'album-chip';
      chip.dataset.kind = entry.kind;
      chip.dataset.album = entry.album;
      chip.dataset.id = entry.kind + ':' + entry.album;
      const selected = entry.kind === state.filter.kind &&
        (entry.kind !== 'album' || entry.album === state.filter.album);
      chip.setAttribute('aria-pressed', selected ? 'true' : 'false');

      const label = document.createElement('span');
      label.textContent = entry.label;
      const count = document.createElement('span');
      count.className = 'album-chip-count';
      count.textContent = String(entry.count);
      chip.append(label, count);

      els.albumList.appendChild(chip);
      if (chip.dataset.id === focusedId) chip.focus({ preventScroll: true });
    });
  }
```

Then replace the whole `render` function with:

```js
  function render() {
    const loading = state.status === 'loading';
    const failed = state.status === 'error';
    const view = loading || failed ? [] : computeView();
    const total = loading || failed ? 0 : state.images.filter(inScope).length;
    state.view = view;

    // Reconcile the grid: reuse existing cards, only move the ones out of place.
    view.forEach((image, index) => {
      const card = getCard(image);
      const current = els.grid.children[index];
      if (current !== card) els.grid.insertBefore(card, current || null);
    });
    while (els.grid.children.length > view.length) els.grid.lastElementChild.remove();
    els.grid.classList.toggle('show-albums', state.filter.kind === 'all');

    els.main.setAttribute('aria-busy', loading ? 'true' : 'false');
    els.skeleton.hidden = !loading;
    els.stateError.hidden = !failed;
    els.stateEmpty.hidden = loading || failed || total > 0;
    els.stateNoMatch.hidden = loading || failed || total === 0 || view.length > 0;
    els.grid.hidden = view.length === 0;
    els.albumBar.hidden = loading || failed;

    if (!els.stateEmpty.hidden) {
      els.emptyTitle.textContent = EMPTY_TITLES[state.filter.kind];
    }
    if (!els.stateNoMatch.hidden) {
      els.noMatchText.textContent = 'No images match “' + state.query.trim() + '”.';
    }

    renderAlbumBar();
    updateCount(total, view.length);
    syncLightbox();
  }
```

`updateCount` does not change.

- [ ] **Step 9: `script.js` loading**

Replace the whole `loadImages` function with:

```js
  async function loadImages() {
    state.status = 'loading';
    render();
    try {
      const data = await api('/api/images');
      const list = data && Array.isArray(data.images) ? data.images : [];
      const albums = data && Array.isArray(data.albums) ? data.albums : [];
      state.images = list.map(normalizeImage).filter(Boolean);
      state.albums = albums
        .map((album) => (album ? album.name : null))
        .filter((name) => typeof name === 'string');
      // The selected album may have been removed on disk since the last load.
      if (state.filter.kind === 'album' && !albumNames().includes(state.filter.album)) {
        state.filter = { kind: 'all', album: null };
      }
      state.status = 'ready';
    } catch (err) {
      state.images = [];
      state.albums = [];
      state.status = 'error';
      els.errorText.textContent = err.message;
      toast(err.message, 'error');
    }
    render();
  }
```

- [ ] **Step 10: `script.js` modal state and lightbox**

Replace the whole `updateModalState` function with:

```js
  function updateModalState() {
    const dialogOpen = !els.confirm.hidden || !els.albumDialog.hidden;
    const anyOpen = !els.lightbox.hidden || dialogOpen;
    document.body.classList.toggle('modal-open', anyOpen);
    els.app.inert = anyOpen;
    // The lightbox sits behind any dialog that is open on top of it.
    els.lightbox.inert = dialogOpen;
  }
```

In `showInLightbox`, replace the line `lightbox.name = image.name;` with:

```js
    lightbox.key = imageKey(image);
```

Replace the whole `openLightbox`, `closeLightbox`, `stepLightbox` and `syncLightbox` functions with:

```js
  function openLightbox(key, opener) {
    const index = state.view.findIndex((image) => imageKey(image) === key);
    if (index === -1) return;
    lightbox.open = true;
    lightbox.opener = opener || null;
    els.lightbox.hidden = false;
    updateModalState();
    showInLightbox(index);
    els.lightboxClose.focus();
  }

  function closeLightbox() {
    if (!lightbox.open) return;
    const lastKey = lightbox.key;
    const opener = lightbox.opener;
    lightbox.open = false;
    lightbox.key = null;
    lightbox.opener = null;
    els.lightbox.hidden = true;
    els.lightboxStage.classList.remove('is-loading');
    els.lightboxImg.removeAttribute('src');
    updateModalState();

    // Return focus to the thumbnail that opened the viewer (or the last one viewed).
    let target = opener && opener.isConnected ? opener : null;
    if (!target && lastKey) {
      const card = cards.get(lastKey);
      if (card && card.isConnected) target = card.querySelector('.card-open');
    }
    (target || els.search).focus();
  }

  function stepLightbox(delta) {
    if (!lightbox.open || state.view.length < 2) return;
    const index = state.view.findIndex((image) => imageKey(image) === lightbox.key);
    showInLightbox((index === -1 ? 0 : index) + delta);
  }

  /** Keep the open lightbox consistent when the list changes underneath it. */
  function syncLightbox() {
    if (!lightbox.open) return;
    const index = state.view.findIndex((image) => imageKey(image) === lightbox.key);
    if (index === -1) closeLightbox();
    else showInLightbox(index);
  }
```

- [ ] **Step 11: `script.js` delete**

Replace the whole `deleteImage` function with:

```js
  async function deleteImage(key, trigger) {
    const image = findImage(key);
    if (!image) return;
    const name = image.name;

    const confirmed = await confirmDialog('“' + name + '” will be permanently removed. This can’t be undone.', trigger);
    if (!confirmed) return;

    const card = cards.get(key);
    if (card) card.classList.add('is-deleting');

    try {
      await api(imageApiPath(image), { method: 'DELETE' });
    } catch (err) {
      if (card) card.classList.remove('is-deleting');
      toast('Couldn’t delete ' + name + ': ' + err.message, 'error');
      return;
    }

    const position = state.view.findIndex((item) => imageKey(item) === key);
    const hadFocus = card ? card.contains(document.activeElement) : false;
    state.images = state.images.filter((item) => imageKey(item) !== key);
    cards.delete(key);
    render();
    toast('Deleted ' + name, 'success');

    // Keep keyboard users in place: move focus to the neighbouring card.
    if (hadFocus || document.activeElement === document.body) {
      const next = state.view[Math.min(Math.max(position, 0), state.view.length - 1)];
      const nextCard = next ? cards.get(imageKey(next)) : null;
      const target = nextCard ? nextCard.querySelector('.card-open') : els.uploadBtn;
      target.focus({ preventScroll: true });
    }
  }
```

- [ ] **Step 12: `script.js` upload**

Replace the whole `addImage` function with:

```js
  function addImage(raw) {
    const image = normalizeImage(raw);
    if (!image) return;
    const key = imageKey(image);
    // A re-upload of the same name into the same album replaces the existing entry.
    state.images = state.images.filter((existing) => imageKey(existing) !== key);
    cards.delete(key);
    state.images.unshift(image);
    if (state.status !== 'ready') state.status = 'ready';
    render();
  }
```

In `enqueueFiles`, replace the line `upload.queue.push(...valid);` with:

```js
    // The target album is fixed when the files are chosen, not when each one is sent.
    const album = uploadAlbum();
    upload.queue.push(...valid.map((file) => ({ file, album })));
```

In `processUploads`, replace from `const file = upload.queue.shift();` through the `});` that closes the `api('/api/upload', ...)` call with:

```js
      const { file, album } = upload.queue.shift();
      updateUploadStatus();
      try {
        const headers = {
          'X-Filename': encodeURIComponent(file.name),
          'Content-Type': file.type || 'application/octet-stream',
        };
        if (album !== null) headers['X-Album'] = encodeURIComponent(album);
        const data = await api('/api/upload', { method: 'POST', headers, body: file });
```

After this edit the loop body reads: destructure, `updateUploadStatus()`, `try {` headers, `api(...)`, `addImage(data && data.image);`, `upload.succeeded += 1;`, `} catch (err) {` unchanged.

- [ ] **Step 13: `script.js` album bar and dialog behaviour**

In `gallery/public/script.js`, directly above the comment block that starts the `Controls + global keyboard` section, add:

```js
  /* ------------------------------------------------------------------ *
   * Albums
   * ------------------------------------------------------------------ */

  function openAlbumDialog(opener) {
    albumDialogOpener = opener || null;
    els.albumName.value = '';
    els.albumError.hidden = true;
    els.albumDialog.hidden = false;
    updateModalState();
    els.albumName.focus();
  }

  function closeAlbumDialog() {
    if (els.albumDialog.hidden) return;
    const opener = albumDialogOpener;
    albumDialogOpener = null;
    els.albumDialog.hidden = true;
    updateModalState();
    if (opener && opener.isConnected) opener.focus();
  }

  async function submitAlbum(event) {
    event.preventDefault();
    if (els.albumCreate.disabled) return;
    els.albumCreate.disabled = true;
    els.albumError.hidden = true;
    try {
      const data = await api('/api/albums', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name: els.albumName.value }),
      });
      const name = data && data.album && typeof data.album.name === 'string' ? data.album.name : null;
      if (!name) throw new Error('Unexpected response from the server.');

      if (!state.albums.includes(name)) state.albums.push(name);
      state.filter = { kind: 'album', album: name };
      closeAlbumDialog();
      render();
      toast('Created album ' + name, 'success');

      const chip = Array.from(els.albumList.children).find((node) => node.dataset.id === 'album:' + name);
      if (chip) chip.focus();
    } catch (err) {
      // Keep the dialog open so the name can be corrected.
      els.albumError.textContent = err.message;
      els.albumError.hidden = false;
      els.albumName.focus();
    } finally {
      els.albumCreate.disabled = false;
    }
  }

  function initAlbums() {
    els.albumList.addEventListener('click', (event) => {
      const chip = event.target.closest('.album-chip');
      if (!chip) return;
      const kind = chip.dataset.kind;
      state.filter = { kind, album: kind === 'album' ? chip.dataset.album : null };
      render();
    });

    els.albumNew.addEventListener('click', () => openAlbumDialog(els.albumNew));
    els.albumForm.addEventListener('submit', submitAlbum);
    els.albumCancel.addEventListener('click', closeAlbumDialog);
    els.albumDialog.addEventListener('click', (event) => {
      if (event.target === els.albumDialog) closeAlbumDialog();
    });
  }

```

- [ ] **Step 14: `script.js` wiring**

In `initControls`, in the delegated grid click listener, replace:

```js
      const name = card.dataset.name;
      if (!findImage(name)) return;

      const deleteBtn = event.target.closest('.card-delete');
      if (deleteBtn) {
        deleteImage(name, deleteBtn);
        return;
      }
      const openBtn = event.target.closest('.card-open');
      if (openBtn) openLightbox(name, openBtn);
```

with:

```js
      const key = card.dataset.key;
      if (!findImage(key)) return;

      const deleteBtn = event.target.closest('.card-delete');
      if (deleteBtn) {
        deleteImage(key, deleteBtn);
        return;
      }
      const openBtn = event.target.closest('.card-open');
      if (openBtn) openLightbox(key, openBtn);
```

In the `document.addEventListener('keydown', ...)` handler, directly above the line `if (lightbox.open) {`, add:

```js
      if (!els.albumDialog.hidden) {
        if (event.key === 'Escape') {
          event.preventDefault();
          closeAlbumDialog();
        } else if (event.key === 'Tab') {
          trapTab(event, els.albumDialog);
        }
        return;
      }

```

In the `Boot` section, directly after the `initConfirm();` line, add:

```js
  initAlbums();
```

- [ ] **Step 15: Check for leftovers of the old identity**

Run: `grep -n "lightbox\.name\|dataset\.name\|cards\.get(name)\|cards\.get(image\.name)\|cards\.delete(name)\|cards\.delete(image\.name)" public/script.js`

Expected: no output.

Run: `node --check public/script.js`

Expected: no output (the file parses).

- [ ] **Step 16: Check it in the browser**

Run `npm start`, read the printed URL, and open it. Tell the user this step needs their eyes if no browser is available to you, and list the checks for them.

Expected:
1. The album bar shows `All 9` and `No album 9`, then `+ New album`. All 9 images show as before.
2. `+ New album`, type `My Trip`, Create: the dialog closes, a chip `My-Trip 0` appears and is selected, the page says "This album is empty.".
3. `+ New album`, type `My Trip` again: the dialog stays open and shows "Album already exists.". Escape closes it.
4. With `My-Trip` selected, drop or pick a PNG/JPG: it appears in the grid, the chip becomes `My-Trip 1`, `All` becomes `10`.
5. Click `All`: the new image's card shows a `My-Trip` label; the nine old ones show none. Click `No album`: nine images, no labels.
6. Search and sort still work inside a selected album. Open an image in the lightbox, step with the arrow keys, close it.
7. Delete the uploaded image from its card: counts go back to `My-Trip 0`, `All 9`.
8. Reload the page: the selection is back on `All`.

Stop the server with Ctrl+C. Leave the `My-Trip` folder for Task 6.

---

### Task 6: Frontend move

**Files:**
- Modify: `gallery/public/index.html`
- Modify: `gallery/public/style.css`
- Modify: `gallery/public/script.js`

**Interfaces:**
- Consumes: `PATCH /api/images/<album>/<name>` with `{ album }` → `{ image }`; from Task 5: `imageKey`, `imageApiPath`, `normalizeImage`, `findImage`, `inScope`, `albumNames`, `cards`, `lightbox.key`, `state.view`, `updateModalState`, `trapTab`, `render`, `toast`, `api`.
- Produces: `.card-move` button in the card template, `#lightbox-move`, `#move-dialog` and its children; `openMoveDialog(key, opener)`, `closeMoveDialog()`, `moveImage(key, targetAlbum)`.

- [ ] **Step 1: Add the move buttons and the dialog**

In `gallery/public/index.html`, inside `<template id="card-template">`, directly above `<button type="button" class="card-delete">`, add:

```html
      <button type="button" class="card-move">
        <svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true" focusable="false">
          <path d="M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2Z" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round"/>
          <path d="M9.5 13h5M12.5 10.5 15 13l-2.5 2.5" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/>
        </svg>
      </button>
```

Inside `<div class="lightbox-actions">`, directly above `<a id="lightbox-download" ...>`, add:

```html
        <button id="lightbox-move" class="lb-btn" type="button" aria-label="Move image to an album">
          <svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true" focusable="false">
            <path d="M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2Z" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round"/>
            <path d="M9.5 13h5M12.5 10.5 15 13l-2.5 2.5" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/>
          </svg>
        </button>
```

Directly above the line `<!-- Toasts -->`, add:

```html
  <!-- Move dialog -->
  <div id="move-dialog" class="confirm" role="dialog" aria-modal="true" aria-labelledby="move-title" aria-describedby="move-message" hidden>
    <div class="confirm-panel">
      <h2 id="move-title" class="confirm-title">Move to…</h2>
      <p id="move-message" class="confirm-message"></p>
      <div id="move-options" class="move-options"></div>
      <div class="confirm-actions">
        <button id="move-cancel" class="btn" type="button">Cancel</button>
      </div>
    </div>
  </div>

```

- [ ] **Step 2: Add the styles**

In `gallery/public/style.css`, inside the `Albums` section added in Task 5, directly above its `@media (max-width: 640px) {` block, add:

```css
.card-move {
  position: absolute;
  top: var(--space-2);
  right: calc(var(--space-2) * 2 + 2.25rem); /* sits left of the delete button */
  display: grid;
  place-items: center;
  width: 2.25rem;
  height: 2.25rem;
  padding: 0;
  border: 0;
  border-radius: 50%;
  background: rgba(12, 9, 6, 0.6);
  color: #fff;
  cursor: pointer;
  opacity: 0;
  transform: scale(0.9);
  -webkit-backdrop-filter: blur(6px);
  backdrop-filter: blur(6px);
  transition: opacity var(--fast) var(--ease), transform var(--fast) var(--ease),
    background-color var(--fast) var(--ease);
}

.card-move:hover {
  background: #c8440f;
}

.card-move:focus-visible {
  outline-color: #fff;
}

.card:hover .card-move,
.card:focus-within .card-move {
  opacity: 1;
  transform: none;
}

@media (hover: none) {
  .card-move {
    opacity: 1;
    transform: none;
  }
}

.move-options {
  display: flex;
  flex-direction: column;
  gap: var(--space-2);
  max-height: 40vh;
  margin-top: var(--space-4);
  padding: 3px; /* room for the focus ring inside the scroll area */
  overflow-y: auto;
}

.move-options:empty {
  display: none;
}

.move-option {
  flex: none;
  justify-content: flex-start;
  width: 100%;
  overflow: hidden;
  text-overflow: ellipsis;
}

```

- [ ] **Step 3: `script.js` elements and state**

In the `els` object, directly after the `albumCreate: $('album-create'),` line, add:

```js
    lightboxMove: $('lightbox-move'),
    moveDialog: $('move-dialog'),
    moveMessage: $('move-message'),
    moveOptions: $('move-options'),
    moveCancel: $('move-cancel'),
```

Directly after the `let albumDialogOpener = null;` line, add:

```js
  let moveKey = null; // key of the image the move dialog is open for
  let moveOpener = null;
```

In `createCard`, directly above the line that sets the `.card-delete` `aria-label`, add:

```js
    card.querySelector('.card-move').setAttribute('aria-label', 'Move ' + image.name + ' to an album');
```

- [ ] **Step 4: `script.js` modal state**

Replace the whole `updateModalState` function with:

```js
  function updateModalState() {
    const dialogOpen = !els.confirm.hidden || !els.albumDialog.hidden || !els.moveDialog.hidden;
    const anyOpen = !els.lightbox.hidden || dialogOpen;
    document.body.classList.toggle('modal-open', anyOpen);
    els.app.inert = anyOpen;
    // The lightbox sits behind any dialog that is open on top of it.
    els.lightbox.inert = dialogOpen;
  }
```

- [ ] **Step 5: `script.js` move behaviour**

In `gallery/public/script.js`, directly above the comment block that starts the `Controls + global keyboard` section (after the `initAlbums` function), add:

```js
  /* ------------------------------------------------------------------ *
   * Move
   * ------------------------------------------------------------------ */

  function openMoveDialog(key, opener) {
    const image = findImage(key);
    if (!image) return;
    moveKey = key;
    moveOpener = opener || null;

    // Every place the image is not already in.
    const targets = [];
    if (image.album !== null) targets.push({ album: null, label: 'No album' });
    albumNames().forEach((name) => {
      if (name !== image.album) targets.push({ album: name, label: name });
    });

    els.moveMessage.textContent = targets.length
      ? image.name
      : 'There are no albums to move “' + image.name + '” to. Create one with “+ New album” first.';
    els.moveOptions.textContent = '';
    targets.forEach((target) => {
      const option = document.createElement('button');
      option.type = 'button';
      option.className = 'btn move-option';
      option.textContent = target.label;
      // An album can never be named "", so "" safely stands for "no album".
      option.dataset.album = target.album === null ? '' : target.album;
      els.moveOptions.appendChild(option);
    });

    els.moveDialog.hidden = false;
    updateModalState();
    (els.moveOptions.firstElementChild || els.moveCancel).focus();
  }

  function closeMoveDialog() {
    if (els.moveDialog.hidden) return;
    const opener = moveOpener;
    moveKey = null;
    moveOpener = null;
    els.moveDialog.hidden = true;
    updateModalState();
    if (opener && opener.isConnected) opener.focus();
  }

  async function moveImage(key, targetAlbum) {
    const image = findImage(key);
    if (!image) return;

    const card = cards.get(key);
    if (card) card.classList.add('is-deleting'); // dimmed and unclickable while the request runs

    let moved;
    try {
      const data = await api(imageApiPath(image), {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ album: targetAlbum }),
      });
      moved = normalizeImage(data && data.image);
      if (!moved) throw new Error('Unexpected response from the server.');
    } catch (err) {
      if (card) card.classList.remove('is-deleting');
      toast('Couldn’t move ' + image.name + ': ' + err.message, 'error');
      return;
    }

    const position = state.view.findIndex((item) => imageKey(item) === key);
    const movedKey = imageKey(moved);

    // Swap the image in place; drop any stale entry that already had the new key.
    state.images = state.images
      .filter((item) => imageKey(item) === key || imageKey(item) !== movedKey)
      .map((item) => (imageKey(item) === key ? moved : item));
    cards.delete(key);
    cards.delete(movedKey);

    // Keep the lightbox on the image if it is still in view, else on its neighbour.
    if (lightbox.open && lightbox.key === key) {
      if (inScope(moved)) {
        lightbox.key = movedKey;
      } else {
        const rest = state.view.filter((item) => imageKey(item) !== key);
        lightbox.key = rest.length ? imageKey(rest[Math.min(Math.max(position, 0), rest.length - 1)]) : null;
      }
    }

    render();
    toast('Moved to ' + (moved.album === null ? 'No album' : moved.album), 'success');

    // The card that had focus may be gone: move focus to what took its place.
    if (!lightbox.open && document.activeElement === document.body) {
      const next = state.view[Math.min(Math.max(position, 0), state.view.length - 1)];
      const nextCard = next ? cards.get(imageKey(next)) : null;
      const target = nextCard ? nextCard.querySelector('.card-open') : els.uploadBtn;
      target.focus({ preventScroll: true });
    }
  }

  function initMove() {
    els.lightboxMove.addEventListener('click', () => {
      if (lightbox.key) openMoveDialog(lightbox.key, els.lightboxMove);
    });

    els.moveOptions.addEventListener('click', (event) => {
      const option = event.target.closest('.move-option');
      if (!option || !moveKey) return;
      const key = moveKey;
      const target = option.dataset.album === '' ? null : option.dataset.album;
      closeMoveDialog();
      moveImage(key, target);
    });

    els.moveCancel.addEventListener('click', closeMoveDialog);
    els.moveDialog.addEventListener('click', (event) => {
      if (event.target === els.moveDialog) closeMoveDialog();
    });
  }

```

- [ ] **Step 6: `script.js` wiring**

In `initControls`, in the delegated grid click listener, directly above the line `const openBtn = event.target.closest('.card-open');`, add:

```js
      const moveBtn = event.target.closest('.card-move');
      if (moveBtn) {
        openMoveDialog(key, moveBtn);
        return;
      }
```

In the `keydown` handler, directly above the line `if (lightbox.open) {` (after the album-dialog block from Task 5), add:

```js
      if (!els.moveDialog.hidden) {
        if (event.key === 'Escape') {
          event.preventDefault();
          closeMoveDialog();
        } else if (event.key === 'Tab') {
          trapTab(event, els.moveDialog);
        }
        return;
      }

```

In the `Boot` section, directly after the `initAlbums();` line, add:

```js
  initMove();
```

- [ ] **Step 7: Syntax check**

Run: `node --check public/script.js`

Expected: no output.

- [ ] **Step 8: Check it in the browser**

Run `npm start`, read the printed URL, and open it. Tell the user this step needs their eyes if no browser is available to you, and list the checks for them.

Expected (the `My-Trip` album from Task 5 exists and is empty):
1. Hover a card: a folder button appears left of the delete button. Click it: the dialog shows the file name and one option, `My-Trip`. Escape closes it and nothing moves.
2. Open it again and click `My-Trip`: toast "Moved to My-Trip", the chips read `No album 8`, `My-Trip 1`, `All 9`. In `All`, that card now carries a `My-Trip` label.
3. Select `My-Trip`, open the image in the lightbox, click the folder button in the top bar, choose `No album`: toast "Moved to No album", the lightbox closes (the album is empty again), the page says "This album is empty.".
4. Select `No album`, open any image in the lightbox, move it to `My-Trip`: the lightbox goes on to the next image instead of closing.
5. In `All`, open an image in the lightbox and move it: the lightbox stays on the same image.
6. Move the test image back so `My-Trip` is empty and `No album` shows 9.

Stop the server with Ctrl+C.

---

### Task 7: Docs and end-to-end verification

**Files:**
- Modify: `CLAUDE.md` (repo root, `e:\sohag\claude\CLAUDE.md`)

**Interfaces:**
- Consumes: the finished server and frontend from Tasks 1-6.
- Produces: the Gallery section of `CLAUDE.md` matching the new behaviour; `gallery/public/images/` back to its 9 files.

- [ ] **Step 1: Update the Gallery intro and commands**

In `CLAUDE.md`, replace:

````markdown
Image gallery with a Node backend and a plain HTML/CSS/JS frontend. It has no dependencies, no build step, no linter and no tests; there is nothing to `npm install`.

### Commands

```
cd gallery
npm start          # same as: node server.js
```
````

with:

````markdown
Image gallery with a Node backend and a plain HTML/CSS/JS frontend. It has no dependencies, no build step and no linter; there is nothing to `npm install`. The API tests use Node's built-in test runner.

### Commands

```
cd gallery
npm start          # same as: node server.js
npm test           # same as: node --test, runs test/api.test.js
```

The tests start the server themselves on a random port against a temporary folder, so they need no running server and never touch `public/images/`. The frontend has no tests.
````

- [ ] **Step 2: Update the architecture paragraph and the API table**

In `CLAUDE.md`, replace everything from the line starting `` `server.js` is the whole backend `` through the last row of the API table (`| `DELETE /api/images/<name>` | `{ ok: true }` |`) with:

```markdown
`server.js` is the whole backend: one `node:http` server (CommonJS) that serves `public/` as static files and exposes a JSON API under `/api`. It exports `createServer({ publicDir })`, which returns the server without listening, and listens only when run directly; the tests rely on that. The filesystem is the database: the gallery is whatever image files sit in `public/images/`, and an album is a folder directly inside it. There is no state to migrate; deleting a file removes it from the gallery, and adding a folder of images by hand adds an album.

API contract, which `public/script.js` depends on:

| Request | Response |
|---|---|
| `GET /api/images` | `{ images: [{ name, album, url, size, mtime }], albums: [{ name, count }] }`. Images from every album, newest first; `album` is `null` outside albums. `albums` includes empty ones, sorted by name. |
| `POST /api/albums` | JSON body `{ name }`. `201 { album: { name, count: 0 } }` with the cleaned-up name; `409` if it exists. |
| `POST /api/upload` | Raw file bytes as the body, filename (URI-encoded) in the `X-Filename` header, optional album (URI-encoded) in `X-Album`. `201 { image: {...} }` |
| `PATCH /api/images/<name>` or `/api/images/<album>/<name>` | JSON body `{ album }`, a name or `null`. Moves the image. `200 { image: {...} }` |
| `DELETE /api/images/<name>` or `/api/images/<album>/<name>` | `{ ok: true }` |
```

- [ ] **Step 3: Add the album rules**

In `CLAUDE.md`, in the list under "Rules built into the server that are easy to break by accident:", directly after the bullet that starts `- The request path is taken raw from`, add:

```markdown
- An album name is 1 to 50 characters of `[A-Za-z0-9._-]`, not starting or ending with a dot and not a Windows device name. Folders that do not fit, and folders inside an album, are ignored by every endpoint. Creating an album cleans the name up; everywhere else the name must already be valid and exist.
- Moving never overwrites: it copies with `COPYFILE_EXCL` under the first free `-1`, `-2` name, restores the modified time so the sort order holds, then deletes the original.
- There is no API to delete or rename an album.
```

- [ ] **Step 4: Update the frontend paragraph**

In `CLAUDE.md`, replace the paragraph starting `The frontend is three files in` with:

```markdown
The frontend is three files in `public/` (`index.html`, `style.css`, `script.js`) with no framework. `script.js` fetches the list from the API and renders everything client-side (album bar, masonry grid, lightbox, search/sort, drag-and-drop upload, move and new-album dialogs, toasts). An image is identified by album plus name (`imageKey`), not by name alone, because two albums can hold the same filename. The only thing stored in the browser is the light/dark theme choice in `localStorage`; the selected album resets to `All` on reload.
```

- [ ] **Step 5: Run the full test suite**

Run (from `gallery/`): `npm test`

Expected: `# tests 25`, `# pass 25`, `# fail 0`.

- [ ] **Step 6: Exercise the real server with curl**

If the `My-Trip` folder from Tasks 5-6 still exists, remove it first: `rmdir public/images/My-Trip`.

Run `npm start` in the background and set `BASE` to the printed URL (for example `BASE=http://localhost:3001`). Then run each command and compare:

```bash
curl -s -X POST "$BASE/api/albums" -d '{"name":"My Trip"}'
# {"album":{"name":"My-Trip","count":0}}
ls -d public/images/My-Trip
# public/images/My-Trip
curl -s -o /dev/null -w "%{http_code}\n" -X POST "$BASE/api/albums" -d '{"name":"My Trip"}'
# 409

SRC=public/images/IMG_20230927_092853-removebg-preview.png
curl -s -X POST "$BASE/api/upload" -H "X-Filename: a.png" -H "X-Album: My-Trip" --data-binary @"$SRC"
# {"image":{"name":"a.png","album":"My-Trip","url":"/images/My-Trip/a.png",...}}
curl -s -o /dev/null -w "%{http_code}\n" "$BASE/images/My-Trip/a.png"
# 200

curl -s "$BASE/api/images" | node -e "let s='';process.stdin.on('data',d=>s+=d).on('end',()=>{const j=JSON.parse(s);console.log(j.images.length, j.images.filter(i=>i.album===null).length, JSON.stringify(j.albums))})"
# 10 9 [{"name":"My-Trip","count":1}]

stat -c %Y public/images/My-Trip/a.png
curl -s -X PATCH "$BASE/api/images/My-Trip/a.png" -d '{"album":null}'
# {"image":{"name":"a.png","album":null,"url":"/images/a.png",...}}
stat -c %Y public/images/a.png
# the same number as the stat above

curl -s -X POST "$BASE/api/upload" -H "X-Filename: a.png" -H "X-Album: My-Trip" --data-binary @"$SRC" > /dev/null
curl -s -X PATCH "$BASE/api/images/a.png" -d '{"album":"My-Trip"}'
# {"image":{"name":"a-1.png","album":"My-Trip",...}}
ls public/images/My-Trip
# a-1.png  a.png

curl -s -o /dev/null -w "%{http_code}\n" -X POST "$BASE/api/upload" -H "X-Filename: b.png" -H "X-Album: nope" --data-binary @"$SRC"
# 404
curl -s -o /dev/null -w "%{http_code}\n" -X PATCH "$BASE/api/images/My-Trip/a.png" -d '{"album":"nope"}'
# 404
curl -s -o /dev/null -w "%{http_code}\n" -X DELETE "$BASE/api/images/..%2F..%2Fserver.js"
# 400
curl -s -o /dev/null -w "%{http_code}\n" -X DELETE "$BASE/api/images/My-Trip/..%2Fa.png"
# 400
ls server.js
# server.js

curl -s -X DELETE "$BASE/api/images/My-Trip/a-1.png"
# {"ok":true}
curl -s -X DELETE "$BASE/api/images/My-Trip/a.png"
# {"ok":true}
```

- [ ] **Step 7: Clean up and stop**

```bash
rmdir public/images/My-Trip
ls public/images | wc -l
# 9
```

Stop the server. Confirm nothing is still listening: `curl -s -o /dev/null -w "%{http_code}\n" "$BASE/api/images"` prints `000`.

- [ ] **Step 8: Report**

Tell the user what passed, with the test count and the curl results, and list under "Not verified" any browser check from Task 5 Step 16 or Task 6 Step 8 that was not actually looked at in a browser.
