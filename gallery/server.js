'use strict';

const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');

const PORT = process.env.PORT || 3000;
const PUBLIC_DIR = path.join(__dirname, 'public');
const IMAGES_DIR = path.join(PUBLIC_DIR, 'images');
const MAX_UPLOAD_BYTES = 10 * 1024 * 1024;
const MAX_NAME_LENGTH = 100;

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

fs.mkdirSync(IMAGES_DIR, { recursive: true });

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

function imageInfo(name, stat) {
  return {
    name,
    url: '/images/' + encodeURIComponent(name),
    size: stat.size,
    mtime: Math.round(stat.mtimeMs),
  };
}

/* ----------------------------- API handlers ----------------------------- */

async function listImages(res) {
  const entries = await fs.promises.readdir(IMAGES_DIR, { withFileTypes: true });
  const images = [];
  for (const entry of entries) {
    if (!entry.isFile() || entry.name.startsWith('.')) continue;
    if (!LIST_EXTENSIONS.has(path.extname(entry.name).toLowerCase())) continue;
    try {
      const stat = await fs.promises.stat(path.join(IMAGES_DIR, entry.name));
      images.push(imageInfo(entry.name, stat));
    } catch {
      // File vanished between readdir and stat; skip it.
    }
  }
  images.sort((a, b) => b.mtime - a.mtime || a.name.localeCompare(b.name));
  sendJson(res, 200, { images });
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
function readBody(req, limit) {
  return new Promise((resolve, reject) => {
    const declared = Number(req.headers['content-length']);
    if (Number.isFinite(declared) && declared > limit) {
      reject(new HttpError(413, 'File is too large. Maximum size is 10 MB.'));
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
        finish(new HttpError(413, 'File is too large. Maximum size is 10 MB.'));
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

// Writes the buffer under the first free name: name.ext, name-1.ext, name-2.ext, ...
// The 'wx' flag makes the existence check and the create a single atomic step.
async function writeUnique(stem, ext, data) {
  for (let i = 0; i < 10000; i++) {
    const name = (i === 0 ? stem : `${stem}-${i}`) + ext;
    try {
      await fs.promises.writeFile(path.join(IMAGES_DIR, name), data, { flag: 'wx' });
      return name;
    } catch (err) {
      if (err.code !== 'EEXIST') throw err;
    }
  }
  throw new HttpError(500, 'Could not find a free filename.');
}

async function uploadImage(req, res) {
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

  const data = await readBody(req, MAX_UPLOAD_BYTES);
  if (data.length === 0) {
    throw new HttpError(400, 'Upload is empty.');
  }

  const name = await writeUnique(stem, ext, data);
  const stat = await fs.promises.stat(path.join(IMAGES_DIR, name));
  sendJson(res, 201, { image: imageInfo(name, stat) });
}

async function deleteImage(res, encodedName) {
  let name;
  try {
    name = decodeURIComponent(encodedName);
  } catch {
    throw new HttpError(400, 'Image name is not valid URI encoding.');
  }

  const isPlainName =
    name.length > 0 &&
    !/[\\/:\0]/.test(name) &&
    name !== '.' &&
    name !== '..' &&
    name === path.basename(name);
  if (!isPlainName || !LIST_EXTENSIONS.has(path.extname(name).toLowerCase())) {
    throw new HttpError(400, 'Invalid image name.');
  }

  const filePath = path.join(IMAGES_DIR, name);
  if (path.dirname(filePath) !== IMAGES_DIR) {
    throw new HttpError(400, 'Invalid image name.');
  }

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

async function handleApi(req, res, pathname) {
  const method = req.method;

  if (pathname === '/api/images' || pathname === '/api/images/') {
    if (method !== 'GET' && method !== 'HEAD') {
      res.setHeader('Allow', 'GET');
      throw new HttpError(405, 'Method not allowed. Use GET.');
    }
    return listImages(res);
  }

  if (pathname === '/api/upload') {
    if (method !== 'POST') {
      res.setHeader('Allow', 'POST');
      throw new HttpError(405, 'Method not allowed. Use POST.');
    }
    return uploadImage(req, res);
  }

  if (pathname.startsWith('/api/images/')) {
    if (method !== 'DELETE') {
      res.setHeader('Allow', 'DELETE');
      throw new HttpError(405, 'Method not allowed. Use DELETE.');
    }
    return deleteImage(res, pathname.slice('/api/images/'.length));
  }

  throw new HttpError(404, 'Unknown API endpoint.');
}

/* ----------------------------- Static files ----------------------------- */

async function serveStatic(req, res, pathname) {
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
  let filePath = path.resolve(PUBLIC_DIR, '.' + path.sep + decoded);
  if (filePath !== PUBLIC_DIR && !filePath.startsWith(PUBLIC_DIR + path.sep)) {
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

async function handleRequest(req, res) {
  // Take the path as sent, minus the query string. (URL parsing would
  // silently normalise "..", which we would rather check ourselves.)
  let pathname = (req.url || '/').split('?')[0].split('#')[0];
  if (!pathname.startsWith('/')) pathname = '/';

  if (pathname === '/api' || pathname.startsWith('/api/')) {
    try {
      await handleApi(req, res, pathname);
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
    await serveStatic(req, res, pathname);
  } catch (err) {
    console.error('Static error:', err);
    if (res.headersSent) res.destroy();
    else sendText(res, 500, 'Internal Server Error');
  }
}

const server = http.createServer((req, res) => {
  handleRequest(req, res).catch((err) => {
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

process.on('uncaughtException', (err) => console.error('Uncaught exception:', err));
process.on('unhandledRejection', (err) => console.error('Unhandled rejection:', err));

// If the port is busy, try the next ones instead of dying silently.
let port = Number(PORT);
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
