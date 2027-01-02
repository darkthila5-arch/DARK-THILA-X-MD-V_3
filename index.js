require('./lib/errlog'); // first, so warnings and errors also show on /sessions
// keep the bot running if a send fails somewhere without a .catch()
process.on('unhandledRejection', (e) => console.error('[unhandled]', e?.message || e));
require('./lib/baileysPatch'); // must run before anything loads Baileys (Business-number support)

const express = require('express');
const path = require('path');
const fs = require('fs');
const crypto = require('crypto');
const QRCode = require('qrcode');
const settings = require('./lib/settings');
const urls = require('./lib/url');
const loader = require('./lib/loader');
const aliveMedia = require('./lib/aliveMedia');
const imgsave = require('./lib/imgsave');
const serverInfo = require('./lib/serverinfo');
const stats = require('./lib/stats');
const follow = require('./lib/follow');
const channelReact = require('./lib/channelreact');
const adminCmds = require('./lib/admincmds');
const premium = require('./lib/premium');
const sewCredits = require('./lib/sewcredits');
const sewOpts = require('./lib/sewopts');
loader.load();
const bot = require('./lib/bot');

const app = express();
app.set('trust proxy', 1);
app.use((req, res, next) => { urls.remember(req); next(); });
const json = express.json({ limit: '8mb' });
app.use((req, res, next) => (['/api/upload', '/api/admin/upload', '/api/admin/restore'].includes(req.path) ? next() : json(req, res, next))); // upload parses after login
app.use('/media', express.static(settings.UPLOAD_DIR));
// link preview (WhatsApp etc.): the og:image needs a full URL, so the tags are added while serving the page
const esc = (t) => String(t).replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
const page = (file) => (req, res) => {
  const base = process.env.PUBLIC_URL || process.env.RAILWAY_PUBLIC_DOMAIN ? urls.base() : `${req.protocol}://${req.get('host')}`;
  const name = esc(settings.get('main').botName);
  const tags = `<meta property="og:type" content="website"><meta property="og:title" content="${name}">` +
    `<meta property="og:description" content="Link your WhatsApp bot"><meta property="og:url" content="${esc(base + req.path)}">` +
    `<meta property="og:image" content="${esc(base + '/og.jpg')}"><meta property="og:image:width" content="720"><meta property="og:image:height" content="720">` +
    `<meta name="twitter:card" content="summary_large_image">`;
  res.send(fs.readFileSync(path.join(__dirname, 'public', file), 'utf8').replace('</title>', () => '</title>' + tags));
};
app.get(['/', '/home'], page('home.html'));
app.get(['/pair', '/pair.html'], page('pair.html'));
app.get(['/settings', '/settings.html'], page('settings.html'));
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
    logo: s.menuImage || s.botImage || '',
    status: online ? 'connected' : (all[0]?.status || 'starting'), uptime: process.uptime(), linked: online > 0,
    sessionCount: all.length, onlineCount: online,
    botName: s.botName, botImage: s.botImage, footer: s.footer, prefix: s.prefix,
    followChannels: follow.list(), ownerName: s.ownerName, commandCount: loader.list().length,
    channelLink: process.env.CHANNEL_LINK || 'https://whatsapp.com/channel/0029VbCEHbvGZNClUjt8aZ46', groupLink: process.env.GROUP_LINK || ''
  });
});

const extras = require('./lib/extras');
app.get('/api/commands', (req, res) =>
  res.json(loader.list().map((c) => ({ name: c.name, aliases: c.aliases || [], category: c.category, desc: c.desc, owner: !!c.owner })))
);

// ───── public self-service linking: a visitor links THEIR OWN number (no admin password) ─────
const hits = { start: new Map(), pair: new Map(), url: new Map() };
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
// maintenance mode: stops NEW public links, running bots are not affected
const MAINT = path.join(settings.DATA_DIR, 'maintenance');
app.get('/api/admin/server', auth, wrap(() => ({ ...serverInfo(), maintenance: fs.existsSync(MAINT), usage: stats.all() })));
app.get('/api/admin/follow', auth, (req, res) => res.json({ links: follow.list() }));
app.post('/api/admin/follow', auth, wrap((req) => { const out = follow.add(req.body.link); bot.followAll(); return out; }));
app.delete('/api/admin/follow', auth, wrap((req) => follow.remove(req.body.link)));
const reactOut = () => ({ ...channelReact.get(), agreed: bot.list().filter((x) => settings.get(x.id).channelReact).length });
app.get('/api/admin/channelreact', auth, wrap(() => reactOut()));
app.post('/api/admin/channelreact', auth, wrap((req) => { channelReact.set(req.body); bot.watchChannels(); return reactOut(); }));
app.get('/api/admin/channels', auth, wrap(() => bot.channelStats()));
app.post('/api/admin/channels', auth, wrap((req) => {
  follow.setOptions(req.body.link, req.body); bot.followAll(); bot.watchChannels(); return bot.channelStats();
}));
app.post('/api/admin/channels/unfollow', auth, wrap((req) => bot.unfollowAll(req.body.link)));
app.get('/api/admin/errors', auth, wrap(() => require('./lib/errlog').list()));
const labelOut = () => bot.list().map((x) => ({ id: x.id, label: x.label, number: x.number, on: settings.get(x.id).channelLabel !== false }));
app.get('/api/admin/label', auth, wrap(() => labelOut()));
app.post('/api/admin/label', auth, wrap((req) => {
  const ids = req.body.s === 'all' ? bot.list().map((x) => x.id) : [String(req.body.s)];
  for (const id of ids) { if (!bot.get(id)) throw new Error('Session not found'); settings.set(id, { channelLabel: req.body.on === true }); }
  return labelOut();
}));
app.post('/api/admin/menustyle', auth, wrap((req) => {
  if (typeof req.body.pills === 'boolean') {
    for (const x of bot.list()) settings.set(x.id, { menuPills: req.body.pills });
    return { changed: bot.list().length };
  }
  if (req.body.price !== undefined) {
    const price = Number(req.body.price);
    if (!Number.isFinite(price) || price < 0) throw new Error('Enter a price');
    for (const x of bot.list()) settings.set(x.id, { catalogPrice: price, catalogCurrency: String(req.body.currency || 'USD') });
    return { changed: bot.list().length };
  }
  if (typeof req.body.boxes === 'boolean') {
    for (const x of bot.list()) settings.set(x.id, { menuBoxes: req.body.boxes });
    return { changed: bot.list().length };
  }
  const on = req.body.catalog === true;
  const ids = bot.list().map((x) => x.id);
  // an older "catalog" menu style goes back to buttons; otherwise each session keeps its own style
  for (const id of ids) settings.set(id, { menuCatalog: on, ...(settings.get(id).menuStyle === 'catalog' ? { menuStyle: 'buttons' } : {}) });
  return { changed: ids.length };
}));
const autodel = require('./lib/autodel');
app.get('/api/admin/autodel', auth, wrap(() => autodel.list()));
app.post('/api/admin/autodel', auth, wrap((req) => {
  const b = req.body || {};
  if (b.op === 'add-text') autodel.addText(b.text);
  else if (b.op === 'del-text') autodel.removeText(String(b.text));
  else if (b.op === 'del-media') autodel.removeMedia(String(b.hash));
  else throw new Error('Unknown action');
  return autodel.list();
}));
app.get('/api/admin/packs', auth, wrap(() => channelReact.PACKS));
app.post('/api/admin/postreact', auth, wrap((req) => bot.reactPost(req.body.link, req.body.pack, req.body.count)));
const backup = require('./lib/backup');
app.get('/api/admin/backup', auth, (req, res) => {
  try { res.attachment(backup.fileName()).type('application/octet-stream').send(backup.make()); }
  catch (e) { res.status(400).json({ error: e.message }); }
});
app.post('/api/admin/restore', auth, express.raw({ type: () => true, limit: '130mb' }), wrap((req) => {
  const files = backup.restore(req.body);
  setTimeout(() => process.exit(1), 800); // the host restarts the app, which loads the restored data
  return { files };
}));
app.post('/api/admin/follow/run', auth, wrap(() => bot.followAll()));
app.get('/api/admin/usage', auth, (req, res) => res.json(extras.usage()));
app.post('/api/admin/maintenance', auth, wrap((req) => { req.body.on ? fs.writeFileSync(MAINT, '1') : fs.rmSync(MAINT, { force: true }); }));
app.post('/api/link/start', wrap((req) => { if (fs.existsSync(MAINT)) throw new Error('Linking is paused for maintenance. Please try again later.'); limit('start', req.ip, 5, 3600e3);
  if (process.env.INVITE_CODE && !crypto.timingSafeEqual(sha(req.body.invite), sha(process.env.INVITE_CODE))) throw new Error('Wrong invite code');
  return bot.createPublic(req.body.label, !!req.body.business, req.body.follow === true); }));
app.get('/api/link/:id/status', linkAuth, wrap(async (req) => {
  const s = bot.get(req.sid);
  return {
    status: s.status, linked: s.status === 'connected', welcomed: !!s.welcomed, error: s.lastError || null, note: s.note || null,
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
app.delete('/api/sessions/:id', auth, wrap(async (req) => { await bot.remove(req.params.id); adminCmds.forget(req.params.id); premium.forget(req.params.id); sewCredits.forget(req.params.id); }));

// admin: premium plans
const premiumOut = () => ({ cmds: premium.cmds(), free: premium.FREE, sessions: bot.list().map((x) => ({ id: x.id, label: x.label, number: x.number, ...premium.plan(x.id) })) });
app.get('/api/admin/premium', auth, wrap(() => premiumOut()));
app.post('/api/admin/premium/session', auth, wrap((req) => {
  const id = String(req.body.s || '');
  if (!bot.get(id)) throw new Error('Session not found');
  premium.give(id, Number(req.body.days));
  return premiumOut();
}));
app.post('/api/admin/premium/cmd', auth, wrap((req) => {
  if (!loader.list().some((c) => c.name === req.body.name)) throw new Error('Unknown command');
  premium.setCmd(req.body.name, req.body.on === true);
  return premiumOut();
}));

// admin: Sew name, usage and credits (main + premium sessions)
const sewOut = () => bot.list().filter((x) => premium.plan(x.id).active).map((x) => {
  const s = settings.get(x.id);
  return { id: x.id, label: x.label, number: x.number, on: x.id === 'main' || !!s.sewOn, name: s.sewName || '', ...sewCredits.view(x.id), ...(x.id === 'main' ? { opts: sewOpts.get() } : {}) };
});
app.get('/api/admin/sew', auth, wrap(() => sewOut()));
app.post('/api/admin/sew', auth, wrap((req) => {
  const { s, limit, add, name, opts } = req.body || {};
  const id = String(s || '');
  if (!bot.get(id)) throw new Error('Session not found');
  if (limit !== undefined || add !== undefined) sewCredits.set(id, { limit, add });
  if (name !== undefined) settings.set(id, { sewName: name });
  if (opts !== undefined && id === 'main') sewOpts.set(opts);
  return sewOut();
}));

// admin: switch commands on/off for one session or for all (no session password needed)
const scopeOf = (v) => {
  const s = String(v || 'all');
  if (s !== 'all' && !bot.get(s)) throw new Error('Session not found');
  return s;
};
app.get('/api/admin/cmds', auth, wrap((req) => {
  const s = scopeOf(req.query.s);
  return { ...adminCmds.view(s), own: s === 'all' ? [] : settings.get(s).disabledCmds };
}));
app.post('/api/admin/cmds', auth, wrap((req) => {
  const s = scopeOf(req.body.s);
  const known = new Set(loader.list().map((c) => c.name));
  const names = (Array.isArray(req.body.names) ? req.body.names : []).filter((n) => known.has(n));
  adminCmds.set(s, names, req.body.on === true);
  return { ...adminCmds.view(s), own: s === 'all' ? [] : settings.get(s).disabledCmds };
}));
app.post('/api/sessions/:id/pair', auth, wrap(async (req) => ({ code: await bot.requestPair(req.params.id, req.body.number) })));
app.get('/api/sessions/:id/qr', auth, wrap(async (req) => {
  const s = bot.get(req.params.id);
  if (!s) throw new Error('Session not found');
  return { status: s.status, number: s.number, label: s.label, error: s.lastError || null, qr: s.qr ? await QRCode.toDataURL(s.qr, { margin: 1, scale: 8 }) : null };
}));

const settingsOut = (id, extra) => ({
  ...settings.raw(id), ...extra, // own values, so admin defaults are not saved into the session
  adminOff: adminCmds.blocked(id),
  sewUsage: sewCredits.view(id),
  premium: premium.plan(id), premiumCmds: premium.cmds(),
  sessionId: id, sessionLabel: bot.get(id).label, sessionOwner: bot.get(id).number || ''
});
// auto replies + scheduled messages (same data as .autoreply and .schedule)
const auto = require('./lib/automod');
const autoOut = (sid) => ({ words: auto.load(sid).words, badAction: auto.load(sid).badAction, replies: auto.load(sid).replies, jobs: auto.load(sid).jobs.map(({ jid, text, at }) => ({ jid, text, at })) });
app.get('/api/auto', sessionAuth, (req, res) => res.json(autoOut(req.sid)));
app.post('/api/auto', sessionAuth, (req, res) => {
  const b = req.body || {}, d = auto.load(req.sid);
  const fail = (error) => res.status(400).json({ error });
  const word = String(b.word || '').trim().toLowerCase(), text = String(b.text || '').trim().slice(0, 500);
  if (b.op === 'bad-add') { // several words at once, separated by commas or new lines
    const add = String(b.words || '').toLowerCase().split(/[,\n]+/).map((w) => w.trim()).filter((w) => w && w.length <= 50);
    if (!add.length) return fail('Type a word');
    const all = [...new Set([...d.words, ...add])];
    if (all.length > 300) return fail('Maximum 300 words');
    d.words = all;
  } else if (b.op === 'bad-del') {
    d.words = d.words.filter((w) => w !== word);
  } else if (b.op === 'bad-action') {
    d.badAction = b.action === 'warn' ? 'warn' : 'delete';
  } else if (b.op === 'reply-add') {
    if (!word || !text || word.length > 100 || word in {}) return fail('Type a word and a reply');
    if (!Object.hasOwn(d.replies, word) && Object.keys(d.replies).length >= 100) return fail('Maximum 100 auto replies');
    d.replies[word] = text;
  } else if (b.op === 'reply-del') {
    if (Object.hasOwn(d.replies, word)) delete d.replies[word];
  } else if (b.op === 'job-add') {
    const to = String(b.to || '').trim(), at = Number(b.at);
    const jid = /^[\d-]+@g\.us$/.test(to) ? to : /^\d{9,15}$/.test(to.replace(/[+\s-]/g, '')) ? to.replace(/\D/g, '') + '@s.whatsapp.net' : '';
    if (!jid) return fail('Type the number with country code, e.g. 94771234567');
    if (!text || !(at > Date.now() && at < Date.now() + 366 * 864e5)) return fail('Type a message and pick a future time');
    try { auto.addJob(req.sid, { jid, by: 'web', text, at }); } catch (e) { return fail('You already have 10 scheduled messages'); }
  } else if (b.op === 'job-del') {
    const i = d.jobs.findIndex((j) => j.at === b.at && j.jid === b.to && j.text === b.text);
    if (i >= 0) d.jobs.splice(i, 1);
  } else return fail('Unknown action');
  auto.save(req.sid);
  res.json(autoOut(req.sid));
});

app.get('/api/settings', sessionAuth, (req, res) => res.json(settingsOut(req.sid)));
app.post('/api/settings', sessionAuth, async (req, res) => {
  const body = { ...(req.body || {}) };
  // an image LINK is downloaded once and kept on the server (links die / block hot-linking; a saved file always works)
  for (const k of ['botImage', 'menuImage', 'aliveImage', 'rejectImg']) {
    const v = String(body[k] || '').trim();
    if (!/^https?:\/\//i.test(v)) continue;
    try { limit('url', req.ip, 30, 3600e3); body[k] = await imgsave.fromUrl(v); }
    catch (e) { console.warn(`[settings] ${k} link kept as it is:`, e.message); }
  }
  settings.set(req.sid, body);
  res.json(settingsOut(req.sid));
});

// "Use this link" button: download the image from a link and keep it on the server
app.post('/api/upload-url', sessionAuth, wrap(async (req) => {
  limit('url', req.ip, 30, 3600e3);
  return { url: await imgsave.fromUrl(req.body?.url) };
}));

// the file arrives as raw bytes; its real type is checked from those bytes below
const rawFile = express.raw({ type: () => true, limit: '50mb' });
function uploadFile(req, res) {
  const kind = String(req.query.kind || '');
  if (!['image', 'audio', 'video'].includes(kind)) return res.status(400).json({ error: 'Send an image, audio or video file' });
  const buf = Buffer.isBuffer(req.body) ? req.body : Buffer.alloc(0);
  const maxMb = kind === 'video' ? 50 : 16;
  if (buf.length > maxMb * 1024 * 1024) return res.status(400).json({ error: `File is too big (max ${maxMb}MB)` });
  let ext;
  if (kind === 'image') ext = imgsave.detect(buf); // real type from the file itself (phones send odd mime types)
  else if (buf.length >= 12) { const t = aliveMedia.detect(buf); if (t?.kinds.includes(kind)) ext = t.ext; }
  if (!ext) return res.status(400).json({ error: 'This file type is not supported' });
  const file = `${Date.now()}-${crypto.randomBytes(4).toString('hex')}.${ext}`;
  fs.writeFileSync(path.join(settings.UPLOAD_DIR, file), buf);
  res.json({ url: '/media/' + file });
}
app.post('/api/upload', sessionAuth, rawFile, uploadFile);
app.post('/api/admin/upload', auth, rawFile, uploadFile);

// admin: default name, footer and media for every session that has none of its own
const defaultsOut = () => {
  const c = settings.raw('_default');
  return Object.fromEntries(settings.DEFAULT_KEYS.map((k) => [k, c[k] === settings.defaults[k] ? '' : c[k]]));
};
app.get('/api/admin/defaults', auth, wrap(() => defaultsOut()));
app.post('/api/admin/defaults', auth, wrap(async (req) => {
  const from = req.body.fromMain === true ? settings.raw('main') : req.body;
  const next = {};
  for (const k of settings.DEFAULT_KEYS) {
    let v = String(from[k] ?? '').trim();
    if (k.endsWith('Image') && /^https?:\/\//i.test(v)) v = await imgsave.fromUrl(v); // keep a copy of linked images
    next[k] = v || settings.defaults[k];
  }
  if (next.aliveVideo) next.aliveVideo = await require('./lib/webvideo')(next.aliveVideo); // so the preview shows a picture
  settings.set('_default', next);
  return defaultsOut();
}));

const PORT = process.env.PORT || 3000;
require('./lib/notify').start(bot);
require('./lib/backup').start(bot);
app.listen(PORT, () => console.log('🌐 Web running on port', PORT));
bot.init().catch((e) => console.error('Bot init failed', e));
