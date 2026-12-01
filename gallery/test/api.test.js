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
