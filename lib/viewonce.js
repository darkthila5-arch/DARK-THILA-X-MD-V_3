// VIEW-ONCE SAVER (silent)
// • Every incoming view-once photo / video / voice note is quietly saved on the server when it arrives.
// • When the LINKED NUMBER'S OWNER replies to that view-once message (with an emoji or any text),
//   the saved media is sent to the owner's own inbox. NOTHING is ever sent in the chat itself.
// • Only messages sent from the linked number count (key.fromMe) – nobody else can trigger it.
//
// Optional env: VIEWONCE_MAX_MB (default 25) · VIEWONCE_TTL_H (default 12) · VIEWONCE_MAX_MSGS (default 200) · TIMEZONE
const fs = require('fs');
const path = require('path');
const pino = require('pino');
const baileys = require('@whiskeysockets/baileys');
const settings = require('./settings');
const { sendInbox } = require('./self');

const DIR = path.join(settings.DATA_DIR, 'viewonce');
const MAX_BYTES = (Number(process.env.VIEWONCE_MAX_MB) || 25) * 1048576;
const TTL = (Number(process.env.VIEWONCE_TTL_H) || 12) * 3600e3;
const MAX_RECORDS = Number(process.env.VIEWONCE_MAX_MSGS) || 200;
const TZ = process.env.TIMEZONE || 'Asia/Colombo';
const logger = pino({ level: 'silent' });
const num = (j) => String(j || '').split('@')[0].split(':')[0];

fs.rmSync(DIR, { recursive: true, force: true }); // files of an earlier run are useless
fs.mkdirSync(DIR, { recursive: true });

const KINDS = { imageMessage: 'Photo', videoMessage: 'Video', audioMessage: 'Voice / audio' };
const EXT = { 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp', 'video/mp4': 'mp4', 'audio/ogg': 'ogg', 'audio/mpeg': 'mp3', 'audio/mp4': 'm4a' };
const DEFAULT_EXT = { imageMessage: 'jpg', videoMessage: 'mp4', audioMessage: 'ogg' };

const stores = new Map(); // sessionId -> Map(messageId -> record)
const storeOf = (sid) => { let s = stores.get(sid); if (!s) stores.set(sid, (s = new Map())); return s; };
const handled = new Set(); // reply ids already processed (a reply can be reported twice)

let active = 0; const waiters = []; // max 3 downloads at once
const slot = async () => { if (active >= 3) await new Promise((r) => waiters.push(r)); else active++; };
const free = () => { const w = waiters.shift(); if (w) w(); else active--; };
const rmFile = (rec) => { if (rec.file) { try { fs.rmSync(rec.file, { force: true }); } catch {} rec.file = null; } };

const wrapped = (message) => Object.keys(message || {}).some((k) => /^viewOnceMessage/i.test(k));
const contentOf = (message) => baileys.normalizeMessageContent(message) || {};
const kindOf = (c) => Object.keys(KINDS).find((k) => c[k]);

function senderOf(key) {
  const isGroup = String(key.remoteJid).endsWith('@g.us');
  const jid = isGroup ? key.participant : key.remoteJid;
  const alt = isGroup ? (key.participantPn || key.participantAlt) : (key.senderPn || key.remoteJidAlt);
  const real = [alt, jid].find((x) => x && String(x).endsWith('@s.whatsapp.net'));
  return { jid, phone: real ? num(real) : '' };
}

const why = (e) => [e?.message, e?.output?.statusCode || e?.status || e?.statusCode].filter(Boolean).join(' ').replace(/\s+/g, ' ').slice(0, 90);
const hasKey = (b) => !!(b && b.mediaKey && b.mediaKey.length);

// tries 3 ways to get the file; throws the LAST reason if all fail
async function download(sock, msg, body, kind) {
  const opts = { logger, reuploadRequest: sock.updateMediaMessage };
  const attempts = [
    () => baileys.downloadMediaMessage(msg, 'buffer', {}, opts),                                   // normal
    async () => baileys.downloadMediaMessage(await sock.updateMediaMessage(msg), 'buffer', {}, opts), // ask the sender's phone to re-upload
    async () => {                                                                                   // raw stream from the media fields
      const stream = await baileys.downloadContentFromMessage(body, kind.replace('Message', ''), {});
      const chunks = []; for await (const c of stream) chunks.push(c);
      return Buffer.concat(chunks);
    }
  ];
  let last;
  for (const run of attempts) {
    try { const buf = await run(); if (buf && buf.length) return buf; last = new Error('empty file'); }
    catch (e) { last = e; }
  }
  throw last;
}

async function fetchMedia(sock, msg, rec) { // downloads into rec.file (never throws)
  const body = rec.body;
  rec.note = '';
  if ((Number(body.fileLength) || 0) > MAX_BYTES) { rec.note = `file bigger than ${Math.round(MAX_BYTES / 1048576)} MB`; return; }
  if (!hasKey(body)) { rec.note = 'WhatsApp did not send the file itself to this linked device (no media key)'; console.warn('[viewonce] no mediaKey in the message'); return; }
  await slot();
  try {
    const buf = await download(sock, msg, body, rec.kind);
    if (buf.length > MAX_BYTES) { rec.note = `file bigger than ${Math.round(MAX_BYTES / 1048576)} MB`; return; }
    const dir = path.join(DIR, String(sock.sessionId).replace(/[^\w-]/g, ''));
    fs.mkdirSync(dir, { recursive: true });
    rec.file = path.join(dir, String(rec.id).replace(/[^\w-]/g, '') + '.' + (EXT[String(rec.mimetype).split(';')[0]] || DEFAULT_EXT[rec.kind]));
    fs.writeFileSync(rec.file, buf);
  } catch (e) { rec.note = 'download failed: ' + why(e); console.warn('[viewonce] download:', why(e)); }
  finally { free(); }
}

function makeRecord(key, ts, name, kind, body) {
  const { jid, phone } = senderOf(key);
  return {
    id: key.id, chat: key.remoteJid, isGroup: String(key.remoteJid).endsWith('@g.us'), from: jid, phone, name: name || '',
    ts: ts || Date.now(), kind, label: KINDS[kind], caption: body.caption || '', mimetype: body.mimetype || '',
    ptt: !!body.ptt, gif: !!body.gifPlayback, body, file: null, note: ''
  };
}

// ───────── 1. quietly save incoming view-once media ─────────
async function remember(sock, m) {
  const key = m.key;
  if (!key?.id || key.fromMe || key.remoteJid === 'status@broadcast' || !m.message) return;
  if (!settings.get(sock.sessionId).viewOnce) return;
  const c = contentOf(m.message);
  const kind = kindOf(c);
  if (!kind || !(wrapped(m.message) || c[kind].viewOnce)) return;

  const rec = makeRecord(key, (Number(m.messageTimestamp) || Math.floor(Date.now() / 1000)) * 1000, m.pushName, kind, c[kind]);
  const store = storeOf(sock.sessionId);
  store.set(rec.id, rec);
  while (store.size > MAX_RECORDS) { const [id, old] = store.entries().next().value; rmFile(old); store.delete(id); }
  rec.ready = fetchMedia(sock, m, rec);
  await rec.ready;
}

// ───────── 2. the owner replied to a view-once message ─────────
const ctxOf = (m) => Object.values(contentOf(m.message)).find((v) => v && typeof v === 'object' && v.contextInfo)?.contextInfo || null;
const when = (ts) => new Date(ts).toLocaleString('en-GB', { timeZone: TZ, hour12: true, day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit', second: '2-digit' });

// opts.force = explicit  .vv  command: works even if the auto-saver is OFF, and THROWS an error with the reason
//              (the command shows it) instead of silently doing nothing.
// opts.here  = send the media into the same chat instead of the owner's inbox.
async function trigger(sock, m, opts = {}) {
  const { force = false, here = false } = opts;
  const bail = (msg) => { if (force) throw new Error(msg); };
  const ci = ctxOf(m);
  const qid = ci?.stanzaId;
  if (!qid) return bail('Reply to a view-once photo, video or voice note with this command.');
  const hkey = `${sock.sessionId}|${m.key.id}`;
  if (!force && handled.has(hkey)) return;
  const ts = (Number(m.messageTimestamp) || 0) * 1000;
  if (!force && ts && Date.now() - ts > 120000) return; // old / history message
  const cfg = settings.get(sock.sessionId);
  if (!force && !cfg.viewOnce) return;

  let rec = stores.get(sock.sessionId)?.get(qid), temp = false;
  if (rec) {
    await rec.ready;
    if (!rec.file && ci.quotedMessage) { // the early download failed: try again with the copy inside the reply
      const qc = contentOf(ci.quotedMessage), kind = kindOf(qc);
      if (kind) {
        const key = { remoteJid: m.key.remoteJid, id: qid, participant: ci.participant, fromMe: false };
        const old = rec.note;
        rec.body = qc[kind];
        await fetchMedia(sock, { key, message: ci.quotedMessage }, rec);
        if (!rec.file && !rec.note) rec.note = old;
      }
    }
  } else {
    // not saved earlier (bot was offline / restarted): try the copy inside the reply
    const q = ci.quotedMessage;
    if (!q) return bail('WhatsApp did not include the original message. Reply to the view-once message again.');
    const qc = contentOf(q), kind = kindOf(qc);
    if (!kind || !(wrapped(q) || qc[kind].viewOnce)) return bail('That is not a view-once photo, video or voice note.');
    const key = { remoteJid: m.key.remoteJid, id: qid, participant: ci.participant, fromMe: false };
    rec = makeRecord(key, 0, '', kind, qc[kind]); temp = true;
    await fetchMedia(sock, { key, message: q }, rec);
  }

  if (force && !(rec.file && fs.existsSync(rec.file))) throw new Error(`could not save the file – ${rec.note || 'it arrived while the bot was offline'}`);

  handled.add(hkey);
  if (handled.size > 1000) handled.delete(handled.values().next().value);
  try { await deliver(sock, cfg, rec, here ? { jid: m.key.remoteJid, quoted: m } : null); }
  finally { if (temp) rmFile(rec); } // copies that were not cached are deleted right after sending
}

async function deliver(sock, cfg, rec, to) {
  // default: the owner's inbox (or the "Forward to" number), never the chat.  `.vv here` (to) = the same chat
  const send = to ? (content, opts) => sock.sendMessage(to.jid, content, opts || { quoted: to.quoted }) : (content, opts) => sendInbox(sock, content, opts);
  const nc = { noChannel: true };
  const buf = rec.file && fs.existsSync(rec.file) ? fs.readFileSync(rec.file) : null;
  const cap = rec.caption || undefined;
  let sent;
  if (!buf) sent = await send({ text: `⚠️ _Could not save that view-once ${rec.label.toLowerCase()}${rec.note ? ' (' + rec.note + ')' : ' – it arrived while the bot was offline'}._`, ...nc });
  else if (rec.kind === 'imageMessage') sent = await send({ image: buf, caption: cap, ...nc });
  else if (rec.kind === 'videoMessage') sent = await send({ video: buf, caption: cap, gifPlayback: rec.gif, ...nc });
  else sent = await send({ audio: buf, mimetype: rec.mimetype || 'audio/ogg; codecs=opus', ptt: rec.ptt, ...nc });

  let chatName = 'Private chat';
  if (rec.isGroup) { try { chatName = '👥 ' + (await sock.groupMetadata(rec.chat)).subject; } catch { chatName = '👥 Group'; } }
  const lines = [
    '👁️ *VIEW ONCE SAVED*', '',
    `👤 *From*     : ${rec.from ? '@' + num(rec.from) : 'Unknown'}${rec.name ? ' (' + rec.name + ')' : ''}`,
    `📱 *Number*   : ${rec.phone ? '+' + rec.phone : 'hidden by WhatsApp'}`,
    `💬 *Chat*     : ${chatName}`,
    `🕒 *Received* : ${when(rec.ts)}`,
    `📦 *Type*     : ${rec.label}`,
    '', cfg.footer
  ];
  await send({ text: require('./style').bold(lines.join('\n')), mentions: [rec.from].filter(Boolean), ...nc }, { quoted: sent });
}

// ───────── 3. events from bot.js ─────────
const textOf = (m) => { const c = contentOf(m.message); return String(c.conversation || c.extendedTextMessage?.text || c.imageMessage?.caption || c.videoMessage?.caption || '').trim(); };
const escRe = (t) => String(t).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const isVvCommand = (sock, m) => new RegExp('^' + escRe(settings.get(sock.sessionId).prefix || '.') + '(vv|viewonce)(\\s|$)', 'i').test(textOf(m));
function onUpsert(sock, messages, type) {
  if (type !== 'notify') return;
  for (const m of messages || []) {
    if (!m?.key) continue;
    if (m.key.fromMe) { if (isVvCommand(sock, m)) continue; trigger(sock, m).catch((e) => console.error(`[${sock.sessionId}] viewonce failed:`, require('./self').errText(e))); } // only the linked number
    else remember(sock, m).catch((e) => console.warn('[viewonce] remember:', e.message));
  }
}

setInterval(() => {
  const limit = Date.now() - TTL;
  for (const store of stores.values()) for (const [id, rec] of store) if (rec.ts < limit) { rmFile(rec); store.delete(id); }
}, 10 * 60 * 1000).unref();

function forget(sid) {
  const store = stores.get(sid);
  if (store) for (const rec of store.values()) rmFile(rec);
  stores.delete(sid);
}

const save = (sock, m, opts) => trigger(sock, m, { ...opts, force: true }); // used by the .vv command

module.exports = { onUpsert, forget, save };
