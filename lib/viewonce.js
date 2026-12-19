// VIEW-ONCE SAVER (silent)
// • Every incoming view-once photo / video / voice note is quietly saved on the server when it arrives.
// • When the LINKED NUMBER'S OWNER replies to that view-once message (with an emoji or any text),
//   the saved media is sent to the owner's own inbox. NOTHING is ever sent in the chat itself.
// • Only messages sent from the linked number count (key.fromMe) – nobody else can trigger it.
//
// NOTE: newer WhatsApp versions no longer deliver view-once media to linked devices (the message arrives as
//       <unavailable type="view_once"/> with no content). So besides the early save, the saver now also
//       (a) uses the copy of the message inside the owner's reply, and (b) asks the owner's phone to re-send it
//       (placeholder resend) when no copy with a media key is available.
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

const KINDS = { imageMessage: 'Photo', videoMessage: 'Video', audioMessage: 'Voice / audio', extendedTextMessage: 'Text', conversation: 'Text' };
const isTextKind = (k) => k === 'extendedTextMessage' || k === 'conversation';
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
const bodyOf = (c, kind) => (kind === 'conversation' ? { text: String(c.conversation || '') } : c[kind]); // 'conversation' is a plain string
const shape = (m) => { try { return Object.keys(m || {}).join(',') + ' > ' + Object.keys(contentOf(m)).join(','); } catch { return '?'; } };

// ids of view-once messages that arrived EMPTY (new WhatsApp behaviour) + people waiting for a message to arrive
const known = new Set();          // 'sid|id' of view-once messages we know about
const asked = new Set();          // 'sid|id' of re-send requests already made
const arrivals = new Map();       // 'sid|id' -> [resolve, ...]
const mark = (set, k) => { set.add(k); if (set.size > 3000) set.delete(set.values().next().value); };
const arrived = (sid, id) => { const k = sid + '|' + id; const w = arrivals.get(k); if (w) { arrivals.delete(k); w.forEach((r) => r(true)); } };
const waitArrival = (sid, id, ms) => new Promise((resolve) => {
  const k = sid + '|' + id;
  const t = setTimeout(() => { const w = (arrivals.get(k) || []).filter((r) => r !== done); if (w.length) arrivals.set(k, w); else arrivals.delete(k); resolve(false); }, ms);
  const done = (v) => { clearTimeout(t); resolve(v); };
  arrivals.set(k, [...(arrivals.get(k) || []), done]);
});

// ask the owner's PHONE to send the message again (works only while the phone is online)
async function askResend(sock, key, force = false, data) {
  const k = sock.sessionId + '|' + key.id;
  if (!force && asked.has(k)) return false;
  mark(asked, k);
  if (typeof sock.requestPlaceholderResend !== 'function') return false;
  const clean = { remoteJid: key.remoteJid, fromMe: false, id: key.id, participant: key.participant };
  try { await sock.requestPlaceholderResend(clean, data); return true; }
  catch (e) { console.warn('[viewonce] resend request failed:', why(e)); return false; }
}

function senderOf(key) {
  const isGroup = String(key.remoteJid).endsWith('@g.us');
  const jid = isGroup ? key.participant : key.remoteJid;
  const alt = isGroup ? (key.participantPn || key.participantAlt) : (key.senderPn || key.remoteJidAlt);
  const real = [alt, jid].find((x) => x && String(x).endsWith('@s.whatsapp.net'));
  return { jid, phone: real ? num(real) : '' };
}

const why = (e) => [e?.message, e?.output?.statusCode || e?.status || e?.statusCode].filter(Boolean).join(' ').replace(/\s+/g, ' ').slice(0, 90);
const noKeyNote = (sock) => sock?.waBrowser === 'web'
  ? 'this number is linked as a web-class device and WhatsApp no longer sends view-once media to those. Unlink it (Sessions page or settings) and link it again – new links are phone-class and receive view-once'
  : 'WhatsApp did not send the file itself to this linked device (no media key)';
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

const have = (rec) => !!rec && (rec.isText ? !!rec.text : !!(rec.file && fs.existsSync(rec.file)));

async function fetchMedia(sock, msg, rec) { // downloads into rec.file (never throws); a text view-once has nothing to download
  const body = rec.body;
  rec.note = '';
  if (rec.isText) { rec.text = String(body.text || ''); if (!rec.text) rec.note = 'the text was not included in the message'; return; }
  if ((Number(body.fileLength) || 0) > MAX_BYTES) { rec.note = `file bigger than ${Math.round(MAX_BYTES / 1048576)} MB`; return; }
  if (!hasKey(body)) { rec.note = noKeyNote(sock); console.warn('[viewonce] no mediaKey in the message'); return; }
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
    ptt: !!body.ptt, gif: !!body.gifPlayback, body, file: null, note: '',
    isText: isTextKind(kind), text: isTextKind(kind) ? String(body.text || '') : ''
  };
}

// ───────── 1. quietly save incoming view-once media ─────────
async function remember(sock, m) {
  const key = m.key;
  if (!key?.id || key.fromMe || key.remoteJid === 'status@broadcast') return;
  if (!settings.get(sock.sessionId).viewOnce) return;
  if (!m.message || !Object.keys(m.message).filter((x) => x !== 'messageContextInfo').length) {
    if (key.isViewOnce) { // new WhatsApp: view-once arrives with NO content on linked devices
      mark(known, sock.sessionId + '|' + key.id);
      console.log(`[${sock.sessionId}] view-once arrived without content – asking the phone to re-send it`);
      setTimeout(() => askResend(sock, key, false, { key, messageTimestamp: m.messageTimestamp, pushName: m.pushName, participant: m.participant }), 1500);
    }
    return;
  }
  const c = contentOf(m.message);
  const kind = kindOf(c);
  if (!kind || !(wrapped(m.message) || bodyOf(c, kind).viewOnce)) return;

  const rec = makeRecord(key, (Number(m.messageTimestamp) || Math.floor(Date.now() / 1000)) * 1000, m.pushName, kind, bodyOf(c, kind));
  const store = storeOf(sock.sessionId);
  store.set(rec.id, rec);
  while (store.size > MAX_RECORDS) { const [id, old] = store.entries().next().value; rmFile(old); store.delete(id); }
  mark(known, sock.sessionId + '|' + rec.id);
  rec.ready = fetchMedia(sock, m, rec);
  await rec.ready;
  arrived(sock.sessionId, rec.id);
}

// ───────── 2. the owner replied to a view-once message ─────────
const ctxOf = (m) => Object.values(contentOf(m.message)).find((v) => v && typeof v === 'object' && v.contextInfo)?.contextInfo || null;
const when = (ts) => new Date(ts).toLocaleString('en-GB', { timeZone: TZ, hour12: true, day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit', second: '2-digit' });

// opts.force = explicit  .vv  command: works even if the auto-saver is OFF, and THROWS an error with the reason
//              (the command shows it) instead of silently doing nothing.
// opts.here  = send the media into the same chat instead of the owner's inbox.
const busy = new Set();
async function trigger(sock, m, opts = {}) {
  const { force = false, here = false } = opts;
  const bail = (msg) => { if (force) throw new Error(msg); };
  const ci = ctxOf(m);
  const qid = ci?.stanzaId;
  if (!qid) return bail('Reply to a view-once photo, video or voice note with this command.');
  const hkey = `${sock.sessionId}|${m.key.id}`;
  if (!force && (handled.has(hkey) || busy.has(hkey))) return;
  const ts = (Number(m.messageTimestamp) || 0) * 1000;
  if (!force && ts && Date.now() - ts > 120000) return; // old / history message
  const cfg = settings.get(sock.sessionId);
  if (!force && !cfg.viewOnce) return;

  busy.add(hkey);
  try {
    const sid = sock.sessionId, qkey = `${sid}|${qid}`;
    const qkeyObj = { remoteJid: m.key.remoteJid, id: qid, participant: ci.participant, fromMe: false };
    const q = ci.quotedMessage;
    const qc = q ? contentOf(q) : {}, qkind = kindOf(qc);
    const qIsVO = !!(q && qkind && (wrapped(q) || bodyOf(qc, qkind).viewOnce));
    const isVO = qIsVO || known.has(qkey) || stores.get(sid)?.has(qid);
    // the emoji / text reply must only react to view-once messages; the .vv command may be used on any photo / video / voice
    if (!isVO && !(force && qkind && !isTextKind(qkind))) { // .vv may be used on any photo / video / voice, but a text only when it is view-once
      if (!force) return;
      console.log(`[${sid}] .vv: quoted message is not view-once (${shape(q)})`);
      return bail(q ? 'That is not a view-once photo, video or voice note.' : 'WhatsApp did not include the original message. Reply to the view-once message again.');
    }

    let rec = stores.get(sid)?.get(qid), temp = false;
    if (rec) await rec.ready;
    const ok = () => have(rec);

    // 1) the copy saved when it arrived, 2) the copy that WhatsApp puts inside the reply
    if (!ok() && q && qkind) {
      const body = bodyOf(qc, qkind);
      if (!rec) { rec = makeRecord(qkeyObj, 0, '', qkind, body); temp = true; } else rec.body = body;
      const old = rec.note;
      await fetchMedia(sock, { key: qkeyObj, message: q }, rec);
      if (!ok() && !rec.note) rec.note = old;
    } else if (!ok() && !q) console.log(`[${sid}] view-once reply had no quoted message – WhatsApp removed it`);
    if (!ok() && q) console.log(`[${sid}] view-once quoted copy unusable (${shape(q)}): ${rec?.note || 'no file'}`);

    // 3) ask the owner's phone to send the view-once message again, then use what arrives
    if (!ok()) {
      const waiting = waitArrival(sid, qid, 6000);
      const sent = await askResend(sock, qkeyObj, true, { key: qkeyObj, messageTimestamp: Math.floor((rec?.ts || Date.now()) / 1000) });
      if (sent && (await waiting)) {
        const got = stores.get(sid)?.get(qid);
        if (got) { await got.ready; if (have(got)) { if (temp && rec) rmFile(rec); rec = got; temp = false; } }
      }
      if (!ok() && rec && !rec.note) rec.note = noKeyNote(sock);
    }

    if (!rec) {
      if (force) throw new Error('Could not read that message. Reply to the view-once message again (phone must be online).');
      handled.add(hkey); // emoji / text reply: tell the owner instead of staying silent
      await sendInbox(sock, { text: `⚠️ _Could not save that view-once – ${noKeyNote(sock)}._`, noChannel: true }).catch((e) => console.warn('[viewonce] notice:', e.message));
      return;
    }
    if (force && !ok()) throw new Error(`could not save ${rec.isText ? 'the text' : 'the file'} – ${rec.note || 'WhatsApp did not give the media to this linked device'}`);

    handled.add(hkey);
    if (handled.size > 1000) handled.delete(handled.values().next().value);
    try { await deliver(sock, cfg, rec, here ? { jid: m.key.remoteJid, quoted: m } : null); }
    finally { if (temp) rmFile(rec); } // copies that were not cached are deleted right after sending
  } finally { busy.delete(hkey); }
}

async function deliver(sock, cfg, rec, to) {
  // default: the owner's inbox (or the "Forward to" number), never the chat.  `.vv here` (to) = the same chat
  const send = to ? (content, opts) => sock.sendMessage(to.jid, content, opts || { quoted: to.quoted }) : (content, opts) => sendInbox(sock, content, opts);
  const nc = { noChannel: true };
  const buf = !rec.isText && rec.file && fs.existsSync(rec.file) ? fs.readFileSync(rec.file) : null;
  const cap = rec.caption || undefined;
  let sent;
  if (rec.isText && rec.text) sent = await send({ text: `📝 ${rec.text}`, ...nc }); // verbatim: no bold styling, links kept
  else if (!buf) sent = await send({ text: `⚠️ _Could not save that view-once ${rec.label.toLowerCase()}${rec.note ? ' (' + rec.note + ')' : ' – it arrived while the bot was offline'}._`, ...nc });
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
  // the details text: try with @mention + quote, then without the mention, then plain – a refused mention / quote must never lose it
  const detail = require('./style').bold(lines.join('\n'));
  const tries = [
    [{ text: detail, mentions: [rec.from].filter(Boolean), ...nc }, { quoted: sent }],
    [{ text: detail, ...nc }, { quoted: sent }],
    [{ text: detail, ...nc }, undefined]
  ];
  let lastErr;
  for (const [content, o] of tries) {
    try { await send(content, o); return; } catch (e) { lastErr = e; }
  }
  console.warn(`[${sock.sessionId}] view-once details text not sent:`, require('./self').errText(lastErr));
}

// ───────── 3. events from bot.js ─────────
const textOf = (m) => { const c = contentOf(m.message); return String(c.conversation || c.extendedTextMessage?.text || c.imageMessage?.caption || c.videoMessage?.caption || '').trim(); };
const escRe = (t) => String(t).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const isVvCommand = (sock, m) => new RegExp('^' + escRe(settings.get(sock.sessionId).prefix || '.') + '(vv|viewonce)(\\s|$)', 'i').test(textOf(m));
function onUpsert(sock, messages, type) {
  if (type !== 'notify' && type !== 'append') return; // the owner's own replies from the phone can arrive as 'append'
  for (const m of messages || []) {
    if (!m?.key) continue;
    if (m.key.fromMe) { if (isVvCommand(sock, m)) continue; trigger(sock, m).catch((e) => console.error(`[${sock.sessionId}] viewonce failed:`, require('./self').errText(e))); } // only the linked number
    else if (type === 'notify') remember(sock, m).catch((e) => console.warn('[viewonce] remember:', e.message));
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

module.exports = { onUpsert, forget, save, _deliver: deliver };
