'use strict';

const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');

const DEFAULT_PUBLIC_DIR = path.join(__dirname, 'public');
const MAX_UPLOAD_BYTES = 10 * 1024 * 1024;
const MAX_NAME_LENGTH = 100;
const MAX_JSON_BYTES = 1024;
const MAX_ALBUM_LENGTH = 50;
const ALBUM_NAME = /^[A-Za-z0-9_-][A-Za-z0-9._-]{0,49}$/;

const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.gif': 'image/gif',
  '.webp': 'image/webp',
  '.avif': 'image/avif',
  '.ico': 'image/x-icon',
};

// Extensions shown in the gallery (and deletable).
const LIST_EXTENSIONS = new Set(['.jpg', '.jpeg', '.png', '.gif', '.webp', '.avif', '.svg']);
// Extensions accepted for upload. SVG is excluded: it can carry script.
const UPLOAD_EXTENSIONS = new Set(['.jpg', '.jpeg', '.png', '.gif', '.webp', '.avif']);
// Device names Windows refuses to treat as ordinary files.
const RESERVED_NAMES = /^(con|prn|aux|nul|com[0-9]|lpt[0-9])$/i;

class HttpError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

function sendJson(res, status, body, extraHeaders) {
  if (res.headersSent) return;
  const payload = JSON.stringify(body);
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Content-Length': Buffer.byteLength(payload),
    'Cache-Control': 'no-store',
    'X-Content-Type-Options': 'nosniff',
    ...extraHeaders,
  });
  res.end(payload);
}

function sendText(res, status, text, extraHeaders) {
  if (res.headersSent) return;
  res.writeHead(status, {
    'Content-Type': 'text/plain; charset=utf-8',
    'Content-Length': Buffer.byteLength(text),
    'X-Content-Type-Options': 'nosniff',
    ...extraHeaders,
  });
  res.end(text);
}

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

/* ----------------------------- API handlers ----------------------------- */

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

// Turns a client-supplied filename into a safe name, or throws HttpError(400).
function sanitizeFilename(raw) {
  // Basename only, whichever separator the client's OS used.
  let name = raw.split(/[\\/]/).pop().trim();
  name = name.replace(/[^A-Za-z0-9._-]/g, '-');

  const ext = path.extname(name).toLowerCase();
  let stem = (ext ? name.slice(0, -ext.length) : name).replace(/^\.+/, '');

  if (!UPLOAD_EXTENSIONS.has(ext)) {
    throw new HttpError(400, 'Unsupported file type. Allowed: jpg, jpeg, png, gif, webp, avif.');
  }
  if (!stem) {
    throw new HttpError(400, 'Filename is empty.');
  }
  if (RESERVED_NAMES.test(stem)) stem = 'file-' + stem;
  stem = stem.slice(0, MAX_NAME_LENGTH);
  return { stem, ext };
}

// Reads the request body, enforcing the size limit while streaming.
function readBody(req, limit, tooLargeMessage = 'File is too large. Maximum size is 10 MB.') {
  return new Promise((resolve, reject) => {
    const declared = Number(req.headers['content-length']);
    if (Number.isFinite(declared) && declared > limit) {
      reject(new HttpError(413, tooLargeMessage));
      return;
    }

    const chunks = [];
    let received = 0;
    let done = false;

    const finish = (err, value) => {
      if (done) return;
      done = true;
      req.off('data', onData);
      req.off('end', onEnd);
      req.off('error', onError);
      req.off('aborted', onAborted);
      if (err) reject(err);
      else resolve(value);
    };
    const onData = (chunk) => {
      received += chunk.length;
      if (received > limit) {
        req.pause(); // stop reading; the socket is closed after the reply
        finish(new HttpError(413, tooLargeMessage));
        return;
      }
      chunks.push(chunk);
    };
    const onEnd = () => finish(null, Buffer.concat(chunks, received));
    const onError = (err) => finish(err);
    const onAborted = () => finish(new HttpError(400, 'Upload was interrupted.'));

    req.on('data', onData);
    req.on('end', onEnd);
    req.on('error', onError);
    req.on('aborted', onAborted);
  });
}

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
  const name = await createUnique(dir, stem, ext, (filePath) =>
    fs.promises.writeFile(filePath, data, { flag: 'wx' })
  );
  const stat = await fs.promises.stat(path.join(dir, name));
  sendJson(res, 201, { image: imageInfo(album, name, stat) });
}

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

async function handleApi(ctx, req, res, pathname) {
  const method = req.method;

  if (pathname === '/api/images' || pathname === '/api/images/') {
    if (method !== 'GET' && method !== 'HEAD') {
      res.setHeader('Allow', 'GET');
      throw new HttpError(405, 'Method not allowed. Use GET.');
    }
    return listImages(ctx, res);
  }

  if (pathname === '/api/albums') {
    if (method !== 'POST') {
      res.setHeader('Allow', 'POST');
      throw new HttpError(405, 'Method not allowed. Use POST.');
    }
    return createAlbum(ctx, req, res);
  }

  if (pathname === '/api/upload') {
    if (method !== 'POST') {
      res.setHeader('Allow', 'POST');
      throw new HttpError(405, 'Method not allowed. Use POST.');
    }
    return uploadImage(ctx, req, res);
  }

  if (pathname.startsWith('/api/images/')) {
    const rest = pathname.slice('/api/images/'.length);
    if (method === 'DELETE') return deleteImage(ctx, res, rest);
    if (method === 'PATCH') return moveImage(ctx, req, res, rest);
    res.setHeader('Allow', 'DELETE, PATCH');
    throw new HttpError(405, 'Method not allowed. Use DELETE or PATCH.');
  }

  throw new HttpError(404, 'Unknown API endpoint.');
}

/* ----------------------------- Static files ----------------------------- */

async function serveStatic(ctx, req, res, pathname) {
  if (req.method !== 'GET' && req.method !== 'HEAD') {
    return sendText(res, 405, 'Method Not Allowed', { Allow: 'GET, HEAD' });
  }

  let decoded;
  try {
    decoded = decodeURIComponent(pathname);
  } catch {
    return sendText(res, 400, 'Bad Request');
  }
  if (decoded.includes('\0')) return sendText(res, 400, 'Bad Request');

  // Resolve and confirm the result is still inside public/.
  let filePath = path.resolve(ctx.publicDir, '.' + path.sep + decoded);
  if (filePath !== ctx.publicDir && !filePath.startsWith(ctx.publicDir + path.sep)) {
    return sendText(res, 403, 'Forbidden');
  }

  let stat;
  try {
    stat = await fs.promises.stat(filePath);
    if (stat.isDirectory()) {
      filePath = path.join(filePath, 'index.html');
      stat = await fs.promises.stat(filePath);
    }
  } catch {
    return sendText(res, 404, 'Not Found');
  }
  if (!stat.isFile()) return sendText(res, 404, 'Not Found');

  const ext = path.extname(filePath).toLowerCase();
  const headers = {
    'Content-Type': MIME_TYPES[ext] || 'application/octet-stream',
    'Content-Length': stat.size,
    'Last-Modified': stat.mtime.toUTCString(),
    'Cache-Control': 'no-cache',
    'X-Content-Type-Options': 'nosniff',
  };
  // An SVG opened directly is a document; forbid it from running script.
  if (ext === '.svg') {
    headers['Content-Security-Policy'] = "default-src 'none'; style-src 'unsafe-inline'";
  }

  const since = Date.parse(req.headers['if-modified-since'] || '');
  if (!Number.isNaN(since) && Math.floor(stat.mtimeMs / 1000) * 1000 <= since) {
    delete headers['Content-Length'];
    res.writeHead(304, headers);
    return res.end();
  }

  res.writeHead(200, headers);
  if (req.method === 'HEAD') return res.end();

  const stream = fs.createReadStream(filePath);
  stream.on('error', () => res.destroy());
  res.on('close', () => stream.destroy());
  stream.pipe(res);
}

/* -------------------------------- Server -------------------------------- */

async function handleRequest(ctx, req, res) {
  // Take the path as sent, minus the query string. (URL parsing would
  // silently normalise "..", which we would rather check ourselves.)
  let pathname = (req.url || '/').split('?')[0].split('#')[0];
  if (!pathname.startsWith('/')) pathname = '/';

  if (pathname === '/api' || pathname.startsWith('/api/')) {
    try {
      await handleApi(ctx, req, res, pathname);
    } catch (err) {
      const status = err instanceof HttpError ? err.status : 500;
      if (status === 500) console.error('API error:', err);
      const message = status === 500 ? 'Internal server error.' : err.message;
      if (status === 413) {
        // We stopped reading the body, so this connection cannot be reused.
        res.once('finish', () => req.destroy());
        sendJson(res, 413, { error: message }, { Connection: 'close' });
      } else {
        sendJson(res, status, { error: message });
      }
      if (res.headersSent && !res.writableEnded) res.destroy();
    }
    return;
  }

  try {
    await serveStatic(ctx, req, res, pathname);
  } catch (err) {
    console.error('Static error:', err);
    if (res.headersSent) res.destroy();
    else sendText(res, 500, 'Internal Server Error');
  }
}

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
