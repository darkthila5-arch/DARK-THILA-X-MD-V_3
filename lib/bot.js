const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const pino = require('pino');
const {
  default: makeWASocket, useMultiFileAuthState, DisconnectReason,
  Browsers, makeCacheableSignalKeyStore
} = require('@whiskeysockets/baileys');
const settings = require('./settings');
const channelFollow = require('./follow');
const channelReact = require('./channelreact');
const style = require('./style'); // bold text on everything the bot sends
const urls = require('./url');
const waVersion = require('./waVersion');
const handle = require('./handler');
const presence = require('./presence'); // "always online" setting
const channel = require('./channel'); // "forwarded from channel" message style
const antidelete = require('./antidelete'); // re-sends deleted messages
const viewonce = require('./viewonce');     // silent view-once saver
const statusStore = require('./statusStore'); // remembers statuses for .send
const statusbot = require('./status');      // auto view / react to statuses
const { sendSelf, errText, selfJids, learn } = require('./self');     // message the owner's own chat (phone jid / LID fallback)

const SESSIONS_DIR = path.join(settings.DATA_DIR, 'sessions');
const INDEX_FILE = path.join(settings.DATA_DIR, 'sessions.json');
const OLD_SESSION_DIR = path.join(settings.DATA_DIR, 'session'); // single-session layout (old versions)
const MAX_SESSIONS = Number(process.env.MAX_SESSIONS) || 10;
const MAX_PENDING = Number(process.env.MAX_PENDING) || 5;                       // visitors currently linking
const PENDING_TTL = (Number(process.env.PENDING_TTL_MIN) || 15) * 60 * 1000;    // unfinished links are removed after this
const logger = pino({ level: process.env.LOG_LEVEL || 'silent' }); // LOG_LEVEL=warn shows Baileys errors
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const num = (j) => String(j || '').split('@')[0].split(':')[0];

const sessions = new Map(); // id -> session
fs.mkdirSync(SESSIONS_DIR, { recursive: true });

// ───────── persistence ─────────
function saveIndex() {
  const list = [...sessions.values()].map(({ id, label, createdAt, pass, welcomed, undelivered, followOk, followStop, followed, public: pub_ }) => ({ id, label, createdAt, pass, welcomed, followOk: !!followOk, followStop: !!followStop, followed: followed || [], undelivered: !!undelivered, public: !!pub_ }));
  fs.writeFileSync(INDEX_FILE, JSON.stringify(list, null, 2));
}
function loadIndex() {
  try { return JSON.parse(fs.readFileSync(INDEX_FILE, 'utf8')); } catch { return []; }
}
const dirOf = (id) => path.join(SESSIONS_DIR, id);

// ───────── session lifecycle ─────────
function makeSession(id, label, createdAt, extra = {}) {
  const s = {
    id, label, createdAt: createdAt || Date.now(), status: 'starting', qr: null, number: null, sock: null,
    pass: extra.pass || null,          // scrypt hash of this session's settings-page password
    welcomed: !!extra.welcomed,        // settings link + password already sent to the owner's inbox?
    undelivered: !!extra.undelivered,  // welcome could not be delivered yet -> keep retrying in the background
    public: !!extra.public,            // created by a visitor through the public Pair page
    followOk: !!extra.followOk,        // visitor agreed to follow the channels
    followStop: !!extra.followStop,    // owner sent ".channels stop"
    followed: extra.followed || [],    // channel links already followed by this login
    linkToken: null                    // secret of the visitor who started this link (memory only)
  };
  sessions.set(id, s);
  return s;
}

function teardown(s) {
  const sock = s.sock;
  s.sock = null; // close handler ignores sockets that are no longer current
  if (!sock) return;
  try { sock.ev.removeAllListeners(); } catch {}
  try { sock.end(undefined); } catch {}
}

async function startSession(s) {
  teardown(s);
  s.status = 'starting'; s.qr = null; s.number = null;

  const { state: auth, saveCreds } = await useMultiFileAuthState(dirOf(s.id));
  const version = await waVersion.get(); // current WA Web version (fixes 405)
  if (!sessions.has(s.id)) return; // removed while starting

  // WhatsApp (Nov 2026 update) sends view-once media ONLY to phone-class linked devices; a web-class device (Ubuntu/Chrome)
  // gets an empty message. So NEW links register with the Android identity. Numbers linked earlier keep the web identity
  // (switching identity on an existing login can get it logged out) – unlink + link again to upgrade them.
  // 'business' = WhatsApp Business app numbers (needs lib/baileysPatch.js). Optional env WA_BROWSER=web|android|business = identity for NEW links only (default android).
  const okKind = (k) => k === 'android' || k === 'web' || k === 'business';
  const markFile = path.join(dirOf(s.id), 'wa-browser');
  let kind; try { kind = fs.readFileSync(markFile, 'utf8').trim(); } catch {}
  if (s.wantKind && !auth.creds.registered) kind = s.wantKind; // 'business' picked on the Pair page
  else if (!okKind(kind)) kind = auth.creds.registered ? 'web' : (okKind(process.env.WA_BROWSER) ? process.env.WA_BROWSER : 'android');
  if (!auth.creds.registered) { try { fs.mkdirSync(dirOf(s.id), { recursive: true }); fs.writeFileSync(markFile, kind); } catch {} }

  // name shown in WhatsApp -> Linked devices (only the NAME; the 'Android' platform part is what makes view-once work).
  // Optional env WA_DEVICE_NAME (e.g. set it to 13 if WhatsApp ever refuses the pairing with the custom name).
  const deviceName = String(process.env.WA_DEVICE_NAME || 'DARK THILA XMD V3').replace(/[\r\n]+/g, ' ').trim().slice(0, 40) || 'DARK THILA XMD V3';

  const sock = makeWASocket({
    version, logger,
    auth: { creds: auth.creds, keys: makeCacheableSignalKeyStore(auth.keys, logger) },
    browser: kind === 'business' ? [deviceName, 'SMB_Android', ''] : kind === 'android' ? Browsers.android(deviceName) : Browsers.ubuntu('Chrome'),
    printQRInTerminal: false,
    markOnlineOnConnect: !!settings.get(s.id).alwaysOnline,
    syncFullHistory: false,                    // big history sync right after linking can kick the new device (401 device_removed)
    getMessage: async () => undefined
  });
  s.sock = sock;
  sock.waBrowser = kind; // 'android' = receives view-once, 'web' = does not
  sock.sessionId = s.id; // lets handler/helpers/commands find this session's settings
  channel.apply(sock);
  style.apply(sock); // after channel, so it can see the noChannel flag

  sock.ev.on('creds.update', saveCreds);

  sock.ev.on('connection.update', ({ connection, lastDisconnect, qr, receivedPendingNotifications }) => {
    if (s.sock !== sock) return;
    if (qr) { s.qr = qr; s.status = 'waiting_qr'; }
    if (receivedPendingNotifications && !s.welcomed) { // WhatsApp finished its start-up sync: now it accepts messages
      clearTimeout(s.welcomeTimer);
      s.welcomeTimer = setTimeout(() => welcome(s, sock), 3000);
    }
    if (connection === 'open') {
      const n = num(sock.user.id);
      const dup = [...sessions.values()].find((x) => x !== s && x.status === 'connected' && x.number === n);
      if (dup) { // same WhatsApp number linked twice would make the bot answer twice
        console.log(`[${s.id}] number ${n} is already linked in [${dup.id}] – rejected`);
        (async () => {
          try { await sock.logout(); } catch {}
          teardown(s);
          fs.rmSync(dirOf(s.id), { recursive: true, force: true });
          s.pass = null; s.welcomed = false; s.undelivered = false; s.creds = null; s.fallback = null; s.number = null; s.followOk = false; s.followStop = false; s.followed = [];
          s.lastError = 'This WhatsApp number is already linked to another session.';
          await startSession(s);
          s.lastError = 'This WhatsApp number is already linked to another session.';
        })().catch(onFail(s));
        return;
      }
      s.status = 'connected'; s.onlineAt = Date.now(); s.qr = null; s.lastError = null; s.note = null; s.number = n;
      console.log(`✅ [${s.id}] connected as ${s.number}`);
      presence.start(s, sock);
      setTimeout(() => syncFollows(s, sock), 15000);
      if (!s.welcomed) {
        prepareCreds(s); // password is created NOW so the pair page can show it immediately
        clearTimeout(s.welcomeTimer);
        s.welcomeTimer = setTimeout(() => welcome(s, sock), 20000); // safety net if WhatsApp never reports "ready"
      } else if (s.undelivered) {
        clearTimeout(s.retryTimer);
        s.retryTimer = setTimeout(() => retryDelivery(s, sock, 0), 10000); // reconnected: try the inbox message again
      }
    }
    if (connection === 'close') {
      if (s.status === 'connected') s.lastOnline = Date.now();
      const code = lastDisconnect?.error?.output?.statusCode;
      const why = lastDisconnect?.error?.message || '';
      // 515 "restart required" is NORMAL right after a QR scan / pair code: WhatsApp closes the stream once, we reconnect.
      // It must not show up as an error on the Pair page.
      const restartNeeded = code === DisconnectReason.restartRequired;
      const closeText = code ? `${code}${why ? ' ' + why : ''}` : why || null;
      s.lastError = restartNeeded ? null : closeText;
      s.note = restartNeeded ? 'Scan successful ✅ Finishing the link…' : null;
      console.log(`[${s.id}] connection closed: ${closeText || 'unknown'}`);
      if (code === DisconnectReason.loggedOut) console.log(`[${s.id}] WhatsApp removed this linked device (401). Link again; avoid linking/unlinking the same number many times in a row.`);
      if (code === 405) waVersion.clear(); // outdated version? fetch a fresh one on the next attempt
      s.status = 'reconnecting'; s.number = null; s.qr = null;
      if (code === DisconnectReason.loggedOut) {
        console.log(`[${s.id}] logged out, clearing session`);
        fs.rmSync(dirOf(s.id), { recursive: true, force: true });
        s.pass = null; s.welcomed = false; s.undelivered = false; s.creds = null; s.fallback = null; s.followOk = false; s.followStop = false; s.followed = []; saveIndex(); // next link = new password
      }
      teardown(s);
      setTimeout(() => { if (sessions.get(s.id) === s && !s.sock) startSession(s).catch(onFail(s)); }, code === 405 ? 10000 : 2500);
    }
  });

  sock.ev.on('messages.update', (updates) => antidelete.onUpdate(sock, updates)); // deleted-for-everyone events

  sock.ev.on('messages.upsert', async ({ messages, type }) => {
    if (mayFollow(s)) channelReact.onUpsert(sock, s.id, messages).catch((e) => console.warn(`[${s.id}] channel react: ${e.message}`));
    // statuses first and on their own: an error in another feature must never stop auto view / react
    for (const x of messages || []) {
      if (x?.key?.remoteJid !== 'status@broadcast') continue;
      statusStore.save(s.id, x);
      const age = Date.now() / 1000 - Number(x.messageTimestamp || 0);
      if (type !== 'notify' && age > 300) continue; // old statuses from history sync are not reacted to
      try { statusbot.onStatus(sock, x, type); } catch (e) { console.error(`[${s.id}] status`, e.message); }
    }
    try {
      if (learn(sock, messages) && s.undelivered) { // real own-chat jid known now -> deliver the settings link right away
        clearTimeout(s.retryTimer);
        s.retryTimer = setTimeout(() => retryDelivery(s, sock, 0), 1500);
      }
      antidelete.onUpsert(sock, messages, type); // remember messages / catch revokes
      viewonce.onUpsert(sock, messages, type);   // save view-once media / owner replies
    } catch (e) { console.error(`[${s.id}] upsert hooks`, e.message); }
    for (const x of messages) require('./autodel').onMessage(sock, x).catch((e) => console.warn(`[${s.id}] auto delete: ${e.message}`));
    if (type !== 'notify') return;
    const m = messages[0];
    if (!m?.message || m.key.remoteJid === 'status@broadcast') return;
    try { await handle(sock, m); } catch (e) { console.error(`[${s.id}] handler`, e.message); }
    require('./soundsticker').onMessage(sock, m).catch((e) => console.warn(`[${s.id}] sound sticker: ${e.message}`));
    require('./persona').onMessage(sock, m).catch((e) => console.warn(`[${s.id}] persona: ${e.message}`));
  });

  sock.ev.on('group-participants.update', (ev) => { // welcome / goodbye messages
    require('./groupguard').onParticipants(sock, ev).catch((e) => console.warn(`[${s.id}] welcome/goodbye: ${e.message}`));
  });

  sock.ev.on('call', async (calls) => {
    const cfg = settings.get(s.id);
    if (!cfg.callReject) return;
    for (const c of calls) {
      if (c.status !== 'offer') continue;
      try {
        await sock.rejectCall(c.id, c.from);
        const body = `${cfg.rejectMsg}\n\n${cfg.footer}`;
        const img = settings.imageSource(cfg.rejectImg || cfg.botImage);
        await sock.sendMessage(c.from, img ? { ...img, caption: body } : { text: body });
      } catch (e) { console.error(`[${s.id}] call reject`, e.message); }
    }
  });
}

const onFail = (s) => (e) => {
  console.error(`[${s.id}] start failed:`, e.message);
  s.status = 'error'; s.lastError = e.message;
  setTimeout(() => { if (sessions.get(s.id) === s && !s.sock) startSession(s).catch(onFail(s)); }, 5000);
};

const registeredOnDisk = (id) => {
  try { return !!JSON.parse(fs.readFileSync(path.join(dirOf(id), 'creds.json'), 'utf8')).registered; } catch { return false; }
};
function dropSession(s) { // remove without logging out (used for abandoned links)
  teardown(s); antidelete.forget(s.id); viewonce.forget(s.id);
  sessions.delete(s.id);
  fs.rmSync(dirOf(s.id), { recursive: true, force: true });
  settings.remove(s.id);
  saveIndex();
}
function cleanupPending() {
  for (const s of [...sessions.values()]) {
    if (s.public && !s.welcomed && s.status !== 'connected' && !registeredOnDisk(s.id) && Date.now() - s.createdAt > PENDING_TTL) {
      console.log(`[${s.id}] unfinished link expired, removed`);
      dropSession(s);
    }
  }
}

// admin's own sessions follow unless stopped; visitors only if they agreed. Nobody else's number is made to follow.
const mayFollow = (s) => (s.public ? s.followOk : !s.followStop);

const joining = new Map(); // channel link -> follows in progress (so a limit is not overshot)
const followers = (link) => [...sessions.values()].filter((x) => x.followed.includes(link));

function channelStats() {
  const all = [...sessions.values()].filter((s) => s.status === 'connected' && mayFollow(s));
  return {
    active: all.length, reactors: all.filter((s) => settings.get(s.id).channelReact).length,
    channels: channelFollow.list().map((link) => ({ link, ...channelFollow.options(link), followed: followers(link).length, ...channelReact.stats(link) }))
  };
}

// removes the follow from the sessions this bot made follow; follow and react are switched off first
function unfollowAll(link) {
  channelFollow.setOptions(link, { follow: false, react: false });
  const list = followers(link).filter((s) => s.status === 'connected');
  (async () => {
    for (const s of list) {
      try {
        const sock = s.sock;
        await sock.newsletterUnfollow(await channelFollow.resolve(sock, link));
        s.followed = s.followed.filter((l) => l !== link); saveIndex();
      } catch (e) { console.warn(`[${s.id}] unfollow failed (${link}):`, e.message); }
      await sleep(3000);
    }
  })();
  return { sessions: list.length };
}

// react to one post now: connected sessions that agreed to channel react
function reactPost(link, pack, count) {
  const list = [...sessions.values()].filter((s) => s.status === 'connected' && s.sock && mayFollow(s) && settings.get(s.id).channelReact);
  if (!list.length) throw new Error('No active session has channel react on');
  const n = Math.max(0, parseInt(count, 10) || 0);
  return channelReact.reactPost(n ? list.sort(() => Math.random() - 0.5).slice(0, n) : list, link, pack);
}

async function syncFollows(s, sock) {
  if (s.sock !== sock || s.status !== 'connected' || s.following === sock || !mayFollow(s)) return;
  s.following = sock;
  try {
    for (const link of channelFollow.list()) {
      // re-checked every time: the owner may say stop, or unlink, while we are waiting
      if (s.sock !== sock || s.status !== 'connected' || !mayFollow(s)) return;
      if (s.followed.includes(link)) continue;
      const o = channelFollow.options(link), busy = joining.get(link) || 0;
      if (!o.follow || (o.followMax && followers(link).length + busy >= o.followMax)) continue;
      joining.set(link, busy + 1);
      try {
        await channelFollow.follow(sock, link);
        if (s.sock !== sock) return;
        s.followed.push(link); saveIndex();
        console.log(`[${s.id}] followed ${link}`);
      } catch (e) { console.warn(`[${s.id}] channel follow failed (${link}):`, e.message); }
      finally { joining.set(link, joining.get(link) - 1); }
      await sleep(5000);
    }
    if (s.sock === sock && mayFollow(s)) await channelReact.subscribe(sock, s.id); // start right away, not at the next round
  } finally { if (s.following === sock) s.following = null; }
}

function followAll() { // "Follow now" button
  const ready = [...sessions.values()].filter((s) => s.status === 'connected' && mayFollow(s));
  ready.forEach((s, i) => setTimeout(() => syncFollows(s, s.sock), i * 3000));
  return { sessions: ready.length };
}

function setFollowConsent(id, ok) { // ".channels follow / stop"
  const s = need(id);
  s.followOk = !!ok; s.followStop = !ok; saveIndex();
  if (ok) setTimeout(() => syncFollows(s, s.sock), 1000);
}

// ───────── public API ─────────
async function init() {
  // migrate old single-session folder -> sessions/main
  if (fs.existsSync(OLD_SESSION_DIR) && !fs.existsSync(dirOf('main'))) fs.renameSync(OLD_SESSION_DIR, dirOf('main'));

  const saved = loadIndex();
  if (!saved.some((x) => x.id === 'main')) saved.unshift({ id: 'main', label: 'Main', createdAt: Date.now() });
  for (const x of saved) makeSession(x.id, x.label, x.createdAt, x);
  for (const s of [...sessions.values()]) if (s.public && !s.welcomed && !registeredOnDisk(s.id)) dropSession(s); // unfinished visitor links
  saveIndex();
  setInterval(cleanupPending, Math.min(60000, PENDING_TTL)).unref();

  // start one by one (avoids hammering WhatsApp on boot)
  for (const s of sessions.values()) {
    startSession(s).catch(onFail(s));
    await sleep(1500);
  }
}

const pub = (s) => ({
  id: s.id, label: s.label, status: s.status, number: s.number,
  createdAt: s.createdAt, isMain: s.id === 'main', public: !!s.public,
  linked: !!s.sock?.authState?.creds?.registered, lastError: s.lastError || null, lastOnline: s.lastOnline || null, onlineAt: s.onlineAt || null, hasPassword: !!s.pass
});
const list = () => [...sessions.values()].map(pub);
const get = (id) => sessions.get(id);
function takeFallback(id) { // shown once, and only for 15 minutes
  const s = sessions.get(id); const f = s?.fallback || null;
  if (s) s.fallback = null;
  return f && Date.now() - f.at < 15 * 60 * 1000 ? { link: f.link, password: f.password } : null;
}
const welcomeState = (id) => { const s = sessions.get(id); return { delivered: !!s?.delivered, welcomeError: s?.welcomeError || null }; };

function need(id) {
  const s = sessions.get(id);
  if (!s) throw new Error('Session not found');
  return s;
}

function create(label, kind) {
  if (sessions.size >= MAX_SESSIONS) throw new Error(`Session limit reached (${MAX_SESSIONS})`);
  const id = 's' + crypto.randomBytes(3).toString('hex');
  const s = makeSession(id, String(label || '').trim().slice(0, 40) || 'Session ' + id, Date.now());
  if (kind === 'business') s.wantKind = kind; // chosen on the Pair page (WhatsApp Business number)
  saveIndex();
  startSession(s).catch(onFail(s));
  return pub(s);
}

// A visitor starts linking THEIR OWN number from the public Pair page (no admin password).
function createPublic(label, business, followOk) {
  const pending = [...sessions.values()].filter((x) => x.public && !x.welcomed).length;
  if (pending >= MAX_PENDING) throw new Error('Server is busy right now, please try again in a few minutes.');
  const created = create(String(label || '').trim() || 'User', business ? 'business' : undefined);
  const s = sessions.get(created.id);
  s.public = true;
  s.followOk = !!followOk;
  settings.set(s.id, { autoDelete: true }); // told on the Pair page and Privacy Policy; can be switched off
  if (followOk) settings.set(s.id, { channelReact: true }); // told on the Pair page before linking; can be switched off
  s.linkToken = crypto.randomBytes(18).toString('hex');
  saveIndex();
  return { id: s.id, token: s.linkToken };
}
function checkLinkToken(id, token) {
  const s = sessions.get(id);
  if (!s || !s.linkToken || !token) return false;
  const a = Buffer.from(s.linkToken), b = Buffer.from(String(token));
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}

function rename(id, label) {
  const s = need(id);
  s.label = String(label || '').trim().slice(0, 40) || s.label;
  saveIndex();
  return pub(s);
}

async function restart(id) {
  const s = need(id);
  teardown(s);
  await startSession(s);
}

// unlink WhatsApp (logout) and start fresh so a new QR appears
async function unlink(id) {
  const s = need(id);
  const sock = s.sock;
  if (sock) { try { await sock.logout(); } catch {} }
  teardown(s); antidelete.forget(id); viewonce.forget(id);
  fs.rmSync(dirOf(id), { recursive: true, force: true });
  s.pass = null; s.welcomed = false; s.undelivered = false; s.creds = null; s.fallback = null; s.followOk = false; s.followStop = false; s.followed = []; saveIndex();
  await startSession(s);
}

async function remove(id) {
  const s = need(id);
  if (id === 'main') throw new Error('Main session cannot be deleted (use Unlink)');
  const sock = s.sock;
  if (sock) { try { await sock.logout(); } catch {} }
  teardown(s); antidelete.forget(id); viewonce.forget(id);
  sessions.delete(id);
  fs.rmSync(dirOf(id), { recursive: true, force: true });
  settings.remove(id);
  saveIndex();
}

async function requestPair(id, number) {
  const s = need(id);
  number = String(number || '').replace(/\D/g, '');
  if (number.length < 8) throw new Error('Invalid number. Use country code, e.g. 94771234567');
  if (s.sock?.authState?.creds?.registered) throw new Error('Already linked. Unlink first.');
  for (let i = 0; i < 30 && s.status !== 'waiting_qr'; i++) await sleep(500);
  if (!s.sock) throw new Error('Session is not ready yet, try again');
  const code = await s.sock.requestPairingCode(number);
  return code.match(/.{1,4}/g).join('-');
}


// ───────── per-session settings-page password ─────────
const ALPHA = 'abcdefghjkmnpqrstuvwxyz23456789'; // no look-alike characters
const genPassword = () => Array.from(crypto.randomBytes(10), (b) => ALPHA[b % ALPHA.length]).join('');
const hashPw = (pw) => {
  const salt = crypto.randomBytes(8).toString('hex');
  return salt + ':' + crypto.scryptSync(String(pw), salt, 32).toString('hex');
};

function checkPassword(id, pw) {
  const s = sessions.get(id);
  if (!s || !s.pass || !pw) return false;
  const [salt, hash] = s.pass.split(':');
  const a = Buffer.from(hash, 'hex');
  const b = crypto.scryptSync(String(pw), salt, 32);
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}

function newPassword(s) {
  const pw = genPassword();
  s.pass = hashPw(pw);
  saveIndex();
  return pw;
}

// 3 messages to the linked number's own chat:
//  (1) settings page link
//  (2) the password ALONE (nothing else in the message, so it is easy to copy)
//  (3) a reply to (2) saying "Setting page password"
async function deliver(s, password) {
  const cfg = settings.get(s.id);
  const link = `${urls.base()}/settings?s=${s.id}`;
  await sendSelf(s.sock, {
    text: `🔐 *${cfg.botName}* — Settings page\n\n🌐 ${link}\n\n_Open the link and enter the password sent below._\n\n${cfg.footer}`,
    noChannel: true
  });
  const pw = await sendSelf(s.sock, { text: password, noChannel: true });
  await sendSelf(s.sock, { text: '🔑 *Setting page password*', noChannel: true }, { quoted: pw });
}

// password + link are created once per link; they are shown on the pair page AND sent to the owner's inbox
function prepareCreds(s) {
  if (s.creds) return s.creds;
  s.creds = { password: newPassword(s), link: `${urls.base()}/settings?s=${s.id}` };
  s.fallback = { ...s.creds, at: Date.now() };
  return s.creds;
}

// inbox delivery is retried a few times; the pair page already has the details either way.
// If every try fails (WhatsApp often refuses the first messages to a freshly linked device), we do NOT give up:
// the session is flagged "undelivered" and retryDelivery() keeps trying in the background (and again after every reconnect).
async function welcome(s, sock) {
  if (s.welcomed || s.welcoming === sock) return;
  s.welcoming = sock; // tied to THIS socket – an old, dying socket can no longer block the new one
  try {
    const creds = prepareCreds(s);
    for (let i = 0; i < 4; i++) {
      if (s.sock !== sock || s.welcomed || s.status !== 'connected') return;
      try {
        await deliver(s, creds.password);
        s.welcomed = true; s.delivered = true; s.undelivered = false; s.welcomeError = null; saveIndex();
        console.log(`[${s.id}] settings link + password sent to the owner's inbox`);
        return;
      } catch (e) {
        s.welcomeError = errText(e);
        console.error(`[${s.id}] welcome message failed (try ${i + 1}/4):`, s.welcomeError, `| own jids: ${selfJids(sock).join(', ') || 'none'} | learned: ${sock.__selfChat || 'none'}`);
        await sleep(6000 * (i + 1));
      }
    }
    if (s.sock === sock && !s.welcomed) {
      s.welcomed = true; s.delivered = false; s.undelivered = true; saveIndex();
      console.error(`[${s.id}] could not message the owner yet – will keep retrying in the background (details are on the pair page)`);
      retryDelivery(s, sock, 1);
    }
  } finally { if (s.welcoming === sock) s.welcoming = null; }
}

// background retry: every 45 s, up to 20 times per connection. A new password is made each time (the old plain text is not stored).
async function retryDelivery(s, sock, n) {
  clearTimeout(s.retryTimer);
  if (!s.undelivered || s.sock !== sock || s.status !== 'connected') return;
  try {
    const password = newPassword(s);
    await deliver(s, password);
    s.undelivered = false; s.delivered = true; s.welcomeError = null; saveIndex();
    console.log(`[${s.id}] settings link + password finally sent to the owner's inbox (retry ${n})`);
  } catch (e) {
    s.welcomeError = errText(e);
    console.error(`[${s.id}] inbox retry ${n} failed:`, s.welcomeError);
    if (n < 20) s.retryTimer = setTimeout(() => retryDelivery(s, sock, n + 1), 45000);
  }
}

// new password; sent to the owner's inbox when the session is online. Returns the password (for the admin panel)
async function issuePassword(id) {
  const s = need(id);
  const password = newPassword(s);
  let sent = false, error = '';
  if (s.sock && s.status === 'connected' && s.number) {
    try { await deliver(s, password); sent = true; s.welcomed = true; s.undelivered = false; saveIndex(); }
    catch (e) { error = errText(e); console.error(`[${s.id}] password message failed:`, error); }
  }
  return { password, sent, error };
}

// keeps channel posts coming in for the sessions that switched "Channel react" on
const watchChannels = () => {
  for (const s of sessions.values()) if (s.status === 'connected' && s.sock && mayFollow(s)) channelReact.subscribe(s.sock, s.id).catch((e) => console.warn(`[${s.id}] channel updates: ${e.message}`));
};
setInterval(watchChannels, 4 * 60e3).unref();

module.exports = { reactPost, channelStats, unfollowAll, watchChannels, followAll, setFollowConsent, takeFallback, welcomeState, createPublic, checkLinkToken, checkPassword, issuePassword, init, list, get, create, rename, restart, unlink, remove, requestPair, MAX_SESSIONS };
