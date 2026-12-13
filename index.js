// keep the bot running if a send fails somewhere without a .catch()
process.on('unhandledRejection', (e) => console.error('[unhandled]', e?.message || e));

const express = require('express');
const path = require('path');
const fs = require('fs');
const crypto = require('crypto');
const QRCode = require('qrcode');
const settings = require('./lib/settings');
const urls = require('./lib/url');
const loader = require('./lib/loader');
loader.load();
const bot = require('./lib/bot');

const app = express();
app.set('trust proxy', 1);
app.use((req, res, next) => { urls.remember(req); next(); });
app.use(express.json({ limit: '8mb' }));
app.use('/media', express.static(settings.UPLOAD_DIR));
// the Pair page is the home page
app.get('/', (req, res) => res.sendFile(path.join(__dirname, 'public', 'pair.html')));
app.use(express.static(path.join(__dirname, 'public'), { extensions: ['html'] }));

const ADMIN_PASSWORD = process.env.ADMIN_PASSWORD || require('crypto').randomBytes(9).toString('base64url');
if (!process.env.ADMIN_PASSWORD) console.warn(`⚠️  ADMIN_PASSWORD not set — temporary password for this run: ${ADMIN_PASSWORD}`);
const sha = (v) => crypto.createHash('sha256').update(String(v || '')).digest();
const isAdmin = (req) => crypto.timingSafeEqual(sha(req.headers['x-admin-password']), sha(ADMIN_PASSWORD));

// brute-force guard: 10 wrong passwords / 10 min / IP
const fails = new Map();
const blocked = (req) => (fails.get(req.ip)?.n >= 10 && fails.get(req.ip).until > Date.now());
const fail = (req, res, counted) => {
  if (!counted && !req.headers['x-admin-password']) return res.status(401).json({ error: 'Wrong password' }); // no password sent = not an attempt
  const f = fails.get(req.ip);
  const n = f && f.until > Date.now() ? f.n + 1 : 1;
  fails.set(req.ip, { n, until: f && f.until > Date.now() ? f.until : Date.now() + 10 * 60 * 1000 });
  return res.status(401).json({ error: 'Wrong password' });
};
const tooMany = (res) => res.status(429).json({ error: 'Too many attempts. Try again in a few minutes.' });

// full admin only (session management)
const auth = (req, res, next) => {
  if (blocked(req)) return tooMany(res);
  return isAdmin(req) ? next() : fail(req, res);
};
// settings page: ONLY that session's own password (sent to the owner's WhatsApp inbox). Admin password does not open it.
const sessionAuth = (req, res, next) => {
  if (blocked(req)) return tooMany(res);
  const id = String(req.query.s || 'main');
  if (!bot.get(id)) return res.status(404).json({ error: 'Session not found' });
  const pw = req.headers['x-session-password'];
  if (!pw) return res.status(401).json({ error: 'Wrong password' }); // no password sent = not an attempt
  if (bot.checkPassword(id, pw)) { req.sid = id; return next(); }
  return fail(req, res, true);
};
const wrap = (fn) => async (req, res) => {
  try { res.json((await fn(req)) ?? { ok: true }); }
  catch (e) { res.status(e.message === 'Session not found' ? 404 : 400).json({ error: e.message }); }
};

app.get('/api/status', (req, res) => {
  const s = settings.get('main');
  const all = bot.list();
  const online = all.filter((x) => x.status === 'connected').length;
  res.json({
    status: online ? 'connected' : (all[0]?.status || 'starting'), uptime: process.uptime(), linked: online > 0,
    sessionCount: all.length, onlineCount: online,
    botName: s.botName, botImage: s.botImage, footer: s.footer, prefix: s.prefix,
    ownerName: s.ownerName, commandCount: loader.list().length
  });
});

app.get('/api/commands', (req, res) =>
  res.json(loader.list().map((c) => ({ name: c.name, aliases: c.aliases || [], category: c.category, desc: c.desc, owner: !!c.owner })))
);

// ───── public self-service linking: a visitor links THEIR OWN number (no admin password) ─────
const hits = { start: new Map(), pair: new Map() };
const limit = (kind, ip, max, windowMs) => {
  const now = Date.now();
  const list = (hits[kind].get(ip) || []).filter((t) => now - t < windowMs);
  if (list.length >= max) throw new Error('Too many attempts. Please try again later.');
  list.push(now); hits[kind].set(ip, list);
};
const linkAuth = (req, res, next) => {
  if (!bot.checkLinkToken(req.params.id, req.headers['x-link-token'])) return res.status(401).json({ error: 'Link session expired' });
  req.sid = req.params.id; next();
};
app.post('/api/link/start', wrap((req) => { limit('start', req.ip, 5, 3600e3); return bot.createPublic(req.body.label); }));
app.get('/api/link/:id/status', linkAuth, wrap(async (req) => {
  const s = bot.get(req.sid);
  return {
    status: s.status, linked: s.status === 'connected', welcomed: !!s.welcomed, error: s.lastError || null,
    fallback: bot.takeFallback(req.sid), ...bot.welcomeState(req.sid),
    qr: s.qr && s.status === 'waiting_qr' ? await QRCode.toDataURL(s.qr, { margin: 1, scale: 8 }) : null
  };
}));
app.post('/api/link/:id/pair', linkAuth, wrap(async (req) => { limit('pair', req.ip, 5, 3600e3); return { code: await bot.requestPair(req.sid, req.body.number) }; }));
app.post('/api/link/:id/restart', linkAuth, wrap(async (req) => {
  if (bot.get(req.sid).status === 'connected') throw new Error('Already linked');
  await bot.restart(req.sid);
}));

// ───── session management (admin) ─────
app.get('/api/sessions', auth, (req, res) => res.json({ sessions: bot.list(), max: bot.MAX_SESSIONS }));
app.post('/api/sessions', auth, wrap((req) => bot.create(req.body.label)));
app.post('/api/sessions/:id/rename', auth, wrap((req) => bot.rename(req.params.id, req.body.label)));
app.post('/api/sessions/:id/password', auth, wrap((req) => bot.issuePassword(req.params.id)));
app.post('/api/sessions/:id/restart', auth, wrap((req) => bot.restart(req.params.id)));
app.post('/api/sessions/:id/unlink', auth, wrap((req) => bot.unlink(req.params.id)));
app.delete('/api/sessions/:id', auth, wrap((req) => bot.remove(req.params.id)));
app.post('/api/sessions/:id/pair', auth, wrap(async (req) => ({ code: await bot.requestPair(req.params.id, req.body.number) })));
app.get('/api/sessions/:id/qr', auth, wrap(async (req) => {
  const s = bot.get(req.params.id);
  if (!s) throw new Error('Session not found');
  return { status: s.status, number: s.number, label: s.label, error: s.lastError || null, qr: s.qr ? await QRCode.toDataURL(s.qr, { margin: 1, scale: 8 }) : null };
}));

const settingsOut = (id, extra) => ({
  ...settings.get(id), ...extra,
  sessionId: id, sessionLabel: bot.get(id).label, sessionOwner: bot.get(id).number || ''
});
app.get('/api/settings', sessionAuth, (req, res) => res.json(settingsOut(req.sid)));
app.post('/api/settings', sessionAuth, (req, res) => {
  settings.set(req.sid, req.body || {});
  res.json(settingsOut(req.sid));
});

app.post('/api/upload', sessionAuth, (req, res) => {
  const m = /^data:image\/(png|jpe?g|webp);base64,(.+)$/.exec(req.body.dataUrl || '');
  if (!m) return res.status(400).json({ error: 'Send a png/jpg/webp image' });
  const file = `${Date.now()}.${m[1] === 'jpeg' ? 'jpg' : m[1]}`;
  fs.writeFileSync(path.join(settings.UPLOAD_DIR, file), Buffer.from(m[2], 'base64'));
  res.json({ url: '/media/' + file });
});


const PORT = process.env.PORT || 3000;
app.listen(PORT, () => console.log('🌐 Web running on port', PORT));
bot.init().catch((e) => console.error('Bot init failed', e));
