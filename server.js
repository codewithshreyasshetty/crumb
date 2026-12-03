'use strict';
const express = require('express');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

// ---------- config ----------
const PORT = process.env.PORT || 3000;
const DATA_DIR = process.env.DATA_DIR || (process.env.VERCEL ? '/tmp/crumb-data' : path.join(__dirname, 'data'));
const UP_DIR = path.join(DATA_DIR, 'uploads');
const DB_FILE = path.join(DATA_DIR, 'db.json');
const SECRET_FILE = path.join(DATA_DIR, 'secret');
const MAX_TEXT = 200 * 1024;
const MAX_FILE = (Number(process.env.MAX_FILE_MB) || 10) * 1024 * 1024;
const MAX_FILES = 10;
const LANGS = ['plaintext','typescript','javascript','python','java','c','cpp','csharp','go','rust','php','ruby','swift','kotlin','sql','html','css','json','yaml','bash','markdown'];
const EXPIRY = { never: 0, '10m': 600e3, '1h': 3600e3, '1d': 86400e3, '1w': 604800e3, '30d': 2592000e3 };

fs.mkdirSync(UP_DIR, { recursive: true });
let SECRET;
try { SECRET = fs.readFileSync(SECRET_FILE); } catch { SECRET = crypto.randomBytes(32); fs.writeFileSync(SECRET_FILE, SECRET); }

// ---------- tiny JSON-file store (swap for SQLite/Postgres later) ----------
const db = { pastes: Object.create(null), files: Object.create(null) };
try {
  const j = JSON.parse(fs.readFileSync(DB_FILE, 'utf8'));
  Object.assign(db.pastes, j.pastes); Object.assign(db.files, j.files);
} catch {}
let writing = false, dirty = false;
function persist() {
  if (writing) { dirty = true; return; }
  writing = true;
  const tmp = DB_FILE + '.tmp';
  const done = () => { writing = false; if (dirty) { dirty = false; persist(); } };
  fs.writeFile(tmp, JSON.stringify(db), err => err ? done() : fs.rename(tmp, DB_FILE, done));
}

// ---------- helpers ----------
const ID_CHARS = 'abcdefghijkmnpqrstuvwxyz23456789';
function newId() {
  let id;
  do { id = [...crypto.randomBytes(7)].map(b => ID_CHARS[b % ID_CHARS.length]).join(''); } while (db.pastes[id]);
  return id;
}
const safeEq = (a, b) => { const A = Buffer.from(String(a)), B = Buffer.from(String(b)); return A.length === B.length && crypto.timingSafeEqual(A, B); };
const sign = s => crypto.createHmac('sha256', SECRET).update(s).digest('hex');
const makeToken = id => { const exp = Date.now() + 3600e3; return `${exp}.${sign(id + '.' + exp)}`; };
function validToken(id, t) {
  if (typeof t !== 'string') return false;
  const [exp, sig] = t.split('.');
  return !!(exp && sig && Number(exp) > Date.now() && safeEq(sig, sign(id + '.' + exp)));
}
const hashPw = (pw, salt) => crypto.scryptSync(pw, salt, 32).toString('hex');
const escAttr = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

function sniff(b) {
  if (b.length >= 8 && b.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) return 'image/png';
  if (b.length >= 3 && b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return 'image/jpeg';
  if (b.length >= 6 && b.subarray(0, 4).toString('latin1') === 'GIF8') return 'image/gif';
  if (b.length >= 12 && b.subarray(0, 4).toString('latin1') === 'RIFF' && b.subarray(8, 12).toString('latin1') === 'WEBP') return 'image/webp';
  return 'application/octet-stream'; // everything else is download-only, never rendered
}
function cleanName(raw) {
  let n = '';
  try { n = decodeURIComponent(String(raw || '')); } catch { n = String(raw || ''); }
  n = n.replace(/[\\/\u0000-\u001f<>:"|?*]/g, '_').trim().slice(0, 120);
  return n || 'file';
}

function getPaste(id) {
  const p = db.pastes[id];
  if (p && p.expiresAt && p.expiresAt <= Date.now()) { removePaste(id); return null; }
  return p || null;
}
function removePaste(id) {
  const p = db.pastes[id];
  if (!p) return;
  for (const fid of p.files) { delete db.files[fid]; fs.unlink(path.join(UP_DIR, fid), () => {}); }
  delete db.pastes[id];
  persist();
}
const isOwner = (p, req) => safeEq(req.get('x-delete-token') || '', p.deleteToken);
const canAccess = (p, req) => !p.pass || isOwner(p, req) || validToken(p.id, req.query.token || req.get('x-token'));
const fileInfo = fid => { const f = db.files[fid]; return { id: f.id, name: f.name, size: f.size, type: f.type }; };
function publicPaste(p) {
  return {
    id: p.id, title: p.title, content: p.content, language: p.language, createdAt: p.createdAt,
    expiresAt: p.expiresAt || null, burn: p.burn, burnedAt: p.burnedAt || null, views: p.views,
    locked: !!p.pass, files: p.files.filter(f => db.files[f]).map(fileInfo)
  };
}
// count a view; "burn after reading" shortens life to 60s on first non-owner view
function touch(p, req) {
  if (isOwner(p, req)) return;
  p.views++;
  if (p.burn && !p.burnedAt) { p.burnedAt = Date.now(); p.expiresAt = Math.min(p.expiresAt || Infinity, Date.now() + 60e3); }
  persist();
}

// ---------- rate limiting ----------
const limiters = [];
function limiter(max, winMs, perId) {
  const hits = new Map(); limiters.push({ hits, winMs });
  return (req, res, next) => {
    const key = req.ip + (perId ? ':' + req.params.id : '');
    const now = Date.now(), list = (hits.get(key) || []).filter(t => now - t < winMs);
    if (list.length >= max) return res.status(429).json({ error: 'Too many requests. Try again in a few minutes.' });
    list.push(now); hits.set(key, list); next();
  };
}
const shareLimit = limiter(30, 600e3), uploadLimit = limiter(60, 600e3), unlockLimit = limiter(10, 600e3, true);

// ---------- app ----------
const app = express();
app.disable('x-powered-by');
if (process.env.TRUST_PROXY) app.set('trust proxy', 1);
const CSP = "default-src 'self'; script-src 'self' https://cdnjs.cloudflare.com; style-src 'self' 'unsafe-inline' https://fonts.googleapis.com; font-src https://fonts.gstatic.com; img-src 'self' data: blob: https:; connect-src 'self'; frame-ancestors 'none'; base-uri 'none'; form-action 'self'";
app.use((req, res, next) => {
  res.set({ 'X-Content-Type-Options': 'nosniff', 'Referrer-Policy': 'no-referrer', 'X-Frame-Options': 'DENY', 'Content-Security-Policy': CSP });
  if (req.path.startsWith('/api') || req.path.startsWith('/raw')) res.set('Cache-Control', 'no-store');
  next();
});
app.use(express.json({ limit: '1mb' }));

app.get('/api/config', (_, res) => res.json({ maxFileBytes: MAX_FILE, maxFiles: MAX_FILES, maxText: MAX_TEXT }));

// upload one file as a raw body; it is linked to a paste when the paste is created
app.post('/api/files', uploadLimit, express.raw({ type: () => true, limit: MAX_FILE }), (req, res) => {
  const buf = req.body;
  if (!Buffer.isBuffer(buf) || !buf.length) return res.status(400).json({ error: 'That file is empty.' });
  const id = crypto.randomBytes(12).toString('hex');
  fs.writeFile(path.join(UP_DIR, id), buf, err => {
    if (err) return res.status(500).json({ error: 'Could not save the file.' });
    db.files[id] = { id, name: cleanName(req.get('x-filename')), size: buf.length, type: sniff(buf), createdAt: Date.now(), pasteId: null };
    persist();
    res.status(201).json(fileInfo(id));
  });
});

app.post('/api/pastes', shareLimit, (req, res) => {
  const b = req.body || {};
  const content = typeof b.content === 'string' ? b.content : '';
  const fileIds = Array.isArray(b.files) ? [...new Set(b.files.map(String))] : [];
  if (Buffer.byteLength(content) > MAX_TEXT) return res.status(413).json({ error: 'Code is over the 200 KB limit.' });
  if (fileIds.length > MAX_FILES) return res.status(400).json({ error: `Attach up to ${MAX_FILES} files.` });
  if (fileIds.some(f => !db.files[f] || db.files[f].pasteId)) return res.status(400).json({ error: 'An attached file is missing. Upload it again.' });
  if (!content.trim() && !fileIds.length) return res.status(400).json({ error: 'Add code or attach a file before sharing.' });

  const id = newId();
  const p = {
    id, title: typeof b.title === 'string' ? b.title.trim().slice(0, 100) : '', content,
    language: LANGS.includes(b.language) ? b.language : 'plaintext',
    createdAt: Date.now(), expiresAt: 0, burn: !!b.burn, burnedAt: 0, views: 0,
    deleteToken: crypto.randomBytes(16).toString('hex'), pass: null, files: fileIds
  };
  const ms = EXPIRY[b.expires] || 0;
  if (ms) p.expiresAt = p.createdAt + ms;
  if (typeof b.password === 'string' && b.password) {
    const salt = crypto.randomBytes(16).toString('hex');
    p.pass = { salt, hash: hashPw(b.password.slice(0, 200), salt) };
  }
  fileIds.forEach(f => { db.files[f].pasteId = id; });
  db.pastes[id] = p; persist();
  res.status(201).json({ id, url: `/p/${id}`, deleteToken: p.deleteToken });
});

app.get('/api/pastes/:id', (req, res) => {
  const p = getPaste(req.params.id);
  if (!p) return res.status(404).json({ error: 'Snippet not found.' });
  if (!canAccess(p, req)) return res.status(401).json({ locked: true, error: 'This snippet is password protected.' });
  touch(p, req);
  const owner = isOwner(p, req);
  const out = { ...publicPaste(p), owner };
  if (owner && p.pass) out.token = makeToken(p.id); // lets the owner load protected attachments
  res.json(out);
});

app.post('/api/pastes/:id/unlock', unlockLimit, (req, res) => {
  const p = getPaste(req.params.id);
  if (!p || !p.pass) return res.status(404).json({ error: 'Snippet not found.' });
  const pw = String((req.body || {}).password || '').slice(0, 200);
  if (!safeEq(hashPw(pw, p.pass.salt), p.pass.hash)) return res.status(403).json({ error: 'Wrong password.' });
  res.json({ token: makeToken(p.id) });
});

app.delete('/api/pastes/:id', (req, res) => {
  const p = getPaste(req.params.id);
  if (!p) return res.status(404).json({ error: 'Snippet not found.' });
  if (!isOwner(p, req)) return res.status(403).json({ error: 'Only the creator can delete this snippet.' });
  removePaste(p.id);
  res.json({ ok: true });
});

// metadata for the "my codes" page (never returns content of protected snippets)
app.get('/api/pastes', (req, res) => {
  const ids = String(req.query.ids || '').split(',').filter(Boolean).slice(0, 200);
  res.json(ids.map(getPaste).filter(Boolean).map(p => ({
    id: p.id, title: p.title, language: p.language, createdAt: p.createdAt, expiresAt: p.expiresAt || null,
    views: p.views, lines: p.content ? p.content.split('\n').length : 0, files: p.files.length,
    locked: !!p.pass, burn: p.burn, preview: p.pass || p.burn ? '' : p.content.slice(0, 200)
  })));
});
app.use('/api', (_, res) => res.status(404).json({ error: 'Not found.' }));

app.get('/raw/:id', (req, res) => {
  const p = getPaste(req.params.id);
  if (!p) return res.status(404).type('text').send('Snippet not found.');
  if (!canAccess(p, req)) return res.status(401).type('text').send('Password required.');
  touch(p, req);
  res.type('text/plain; charset=utf-8').send(p.content);
});

// attachments: only sniffed images are shown inline; everything else downloads
app.get('/f/:id', (req, res) => {
  const f = db.files[req.params.id];
  const p = f && f.pasteId && getPaste(f.pasteId);
  if (!p) return res.status(404).type('text').send('File not found.');
  if (!canAccess(p, req)) return res.status(401).type('text').send('Password required.');
  const inline = f.type.startsWith('image/') && !req.query.dl;
  const ascii = f.name.replace(/[^\x20-\x7e]/g, '_').replace(/["\\]/g, '_');
  res.set({
    'Content-Type': f.type, 'Content-Length': f.size,
    'Content-Disposition': `${inline ? 'inline' : 'attachment'}; filename="${ascii}"; filename*=UTF-8''${encodeURIComponent(f.name)}`,
    'Content-Security-Policy': "sandbox; default-src 'none'", 'Cache-Control': 'private, max-age=3600'
  });
  fs.createReadStream(path.join(UP_DIR, f.id)).on('error', () => res.destroy()).pipe(res);
});

// ---------- pages ----------
const pub = path.join(__dirname, 'public');
const viewTpl = fs.readFileSync(path.join(pub, 'view.html'), 'utf8');
app.get('/p/:id', (req, res) => {
  const p = getPaste(req.params.id);
  let html = viewTpl;
  if (p) {
    const hide = p.pass || p.burn; // never leak protected or one-time content into link previews
    const t = hide ? 'Shared snippet' : (p.title || `${p.language} snippet`);
    const d = hide ? 'Open to view this snippet.' : (p.content.slice(0, 160).replace(/\s+/g, ' ') || `${p.files.length} attached file(s)`);
    html = html.replace('<title>crumb • snippet</title>', `<title>${escAttr(t)} • crumb</title>`)
      .replace('<!--meta-->', `<meta property="og:title" content="${escAttr(t)}"><meta property="og:description" content="${escAttr(d)}"><meta property="og:site_name" content="crumb"><meta name="description" content="${escAttr(d)}">`);
  }
  res.status(p ? 200 : 404).type('html').send(html);
});
app.get('/me', (_, res) => res.sendFile(path.join(pub, 'me.html')));
app.use(express.static(pub));
app.use((_, res) => res.status(404).sendFile(path.join(pub, 'index.html')));
app.use((err, req, res, next) => {
  if (err.type === 'entity.too.large') return res.status(413).json({ error: 'That is too large to share.' });
  if (err.type === 'entity.parse.failed') return res.status(400).json({ error: 'Bad request.' });
  console.error(err);
  res.status(500).json({ error: 'Something went wrong.' });
});

// ---------- housekeeping ----------
function sweep() {
  const now = Date.now();
  for (const id of Object.keys(db.pastes)) getPaste(id);
  for (const f of Object.values(db.files)) {
    if (!f.pasteId && now - f.createdAt > 3600e3) { delete db.files[f.id]; fs.unlink(path.join(UP_DIR, f.id), () => {}); persist(); }
  }
  for (const { hits, winMs } of limiters) for (const [k, l] of hits) if (!l.some(t => now - t < winMs)) hits.delete(k);
}
sweep(); setInterval(sweep, 60e3).unref();

if (!process.env.VERCEL) {
  app.listen(PORT, () => console.log(`crumb running at http://localhost:${PORT}`));
}

module.exports = app;
