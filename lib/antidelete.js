// ANTI-DELETE: when someone deletes a message (delete for everyone), the bot re-sends it to the
// session owner's inbox (or the same chat) and replies to it with the sender / chat / time details.
// Supports text, image, video, audio / voice, sticker, document, location, contact(s) and view-once media.
//
// How it works: every incoming message is remembered for a few hours (text in RAM, media downloaded to
// DATA_DIR/antidelete/<session>/). When WhatsApp tells us a message was revoked we look it up and send it.
// Nothing is kept after the TTL, after a restart, or once the deleted message has been delivered.
//
// Optional env:  ANTIDELETE_MAX_MB (default 25 per media file) · ANTIDELETE_TTL_H (default 6)
//                ANTIDELETE_MAX_MSGS (default 2000 per session) · TIMEZONE (default Asia/Colombo)
const fs = require('fs');
const path = require('path');
const pino = require('pino');
const baileys = require('@whiskeysockets/baileys');
const settings = require('./settings');

const DIR = path.join(settings.DATA_DIR, 'antidelete');
const MAX_BYTES = (Number(process.env.ANTIDELETE_MAX_MB) || 25) * 1048576;
const TTL = (Number(process.env.ANTIDELETE_TTL_H) || 6) * 3600e3;
const MAX_RECORDS = Number(process.env.ANTIDELETE_MAX_MSGS) || 2000;
const TZ = process.env.TIMEZONE || 'Asia/Colombo';
const logger = pino({ level: 'silent' });
const num = (j) => String(j || '').split('@')[0].split(':')[0];

fs.rmSync(DIR, { recursive: true, force: true }); // leftovers of a previous run are useless (records live in RAM)
fs.mkdirSync(DIR, { recursive: true });

const MEDIA = { imageMessage: 'Image', videoMessage: 'Video', ptvMessage: 'Video (round)', audioMessage: 'Audio', stickerMessage: 'Sticker', documentMessage: 'Document' };
const OTHER = { conversation: 'Text', extendedTextMessage: 'Text', locationMessage: 'Location', liveLocationMessage: 'Live location', contactMessage: 'Contact', contactsArrayMessage: 'Contacts' };
const EXT = { 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp', 'video/mp4': 'mp4', 'audio/ogg': 'ogg', 'audio/mpeg': 'mp3', 'audio/mp4': 'm4a' };

const stores = new Map(); // sessionId -> Map(messageId -> record)
const storeOf = (sid) => { let s = stores.get(sid); if (!s) stores.set(sid, (s = new Map())); return s; };

// at most 3 media downloads at the same time (keeps RAM low in busy groups)
let active = 0; const waiters = [];
const slot = async () => { if (active >= 3) await new Promise((r) => waiters.push(r)); else active++; };
const free = () => { const w = waiters.shift(); if (w) w(); else active--; };

const rmFile = (rec) => { if (rec.file) { try { fs.rmSync(rec.file, { force: true }); } catch {} rec.file = null; } };

function senderOf(key) {
  const isGroup = String(key.remoteJid).endsWith('@g.us');
  const jid = isGroup ? key.participant : key.remoteJid;
  const alt = isGroup ? (key.participantPn || key.participantAlt) : (key.senderPn || key.remoteJidAlt);
  const real = [alt, jid].find((x) => x && String(x).endsWith('@s.whatsapp.net'));
  return { jid, phone: real ? num(real) : '' };
}

// ───────── 1. remember every incoming message ─────────
async function remember(sock, m) {
  const key = m.key;
  const jid = key?.remoteJid || '';
  if (!key?.id || key.fromMe || jid === 'status@broadcast' || jid.endsWith('@newsletter') || !m.message) return;
  if (!settings.get(sock.sessionId).antidelete) return;

  const c = baileys.normalizeMessageContent(m.message) || {};
  const kind = Object.keys(c).find((k) => MEDIA[k] || OTHER[k]);
  if (!kind) return; // reactions, protocol messages, polls … are ignored
  const body = c[kind] || {};
  const { jid: from, phone } = senderOf(key);

  const rec = {
    id: key.id, sid: sock.sessionId, chat: jid, isGroup: jid.endsWith('@g.us'),
    from, phone, name: m.pushName || '', ts: (Number(m.messageTimestamp) || Math.floor(Date.now() / 1000)) * 1000,
    kind, label: MEDIA[kind] || OTHER[kind],
    viewOnce: !!body.viewOnce || Object.keys(m.message).some((k) => /^viewOnceMessage/i.test(k)),
    text: typeof c.conversation === 'string' ? c.conversation : (c.extendedTextMessage?.text || ''),
    caption: body.caption || '', mimetype: body.mimetype || '', fileName: body.fileName || '',
    ptt: !!body.ptt, gif: !!body.gifPlayback, file: null, note: ''
  };
  if (kind === 'locationMessage' || kind === 'liveLocationMessage')
    rec.loc = { degreesLatitude: body.degreesLatitude, degreesLongitude: body.degreesLongitude, name: body.name, address: body.address };
  if (kind === 'contactMessage') rec.contacts = { displayName: body.displayName, contacts: [{ vcard: body.vcard }] };
  if (kind === 'contactsArrayMessage') rec.contacts = { displayName: body.displayName, contacts: (body.contacts || []).map((x) => ({ vcard: x.vcard })) };

  const store = storeOf(sock.sessionId);
  store.set(rec.id, rec);
  while (store.size > MAX_RECORDS) { // drop the oldest
    const [oldId, old] = store.entries().next().value;
    rmFile(old); store.delete(oldId);
  }

  if (MEDIA[kind]) {
    rec.ready = (async () => {
      if ((Number(body.fileLength) || 0) > MAX_BYTES) { rec.note = `file bigger than ${Math.round(MAX_BYTES / 1048576)} MB`; return; }
      await slot();
      try {
        const buf = await baileys.downloadMediaMessage(m, 'buffer', {}, { logger, reuploadRequest: sock.updateMediaMessage });
        if (buf.length > MAX_BYTES) { rec.note = `file bigger than ${Math.round(MAX_BYTES / 1048576)} MB`; return; }
        const ext = EXT[String(rec.mimetype).split(';')[0]] || path.extname(rec.fileName).slice(1) || 'bin';
        const dir = path.join(DIR, sock.sessionId.replace(/[^\w-]/g, ''));
        fs.mkdirSync(dir, { recursive: true });
        rec.file = path.join(dir, rec.id.replace(/[^\w-]/g, '') + '.' + ext);
        fs.writeFileSync(rec.file, buf);
      } catch (e) { rec.note = 'download failed'; console.warn('[antidelete] download:', e.message); }
      finally { free(); }
    })();
  }
}

// ───────── 2. a message was deleted ─────────
const when = (ts) => new Date(ts).toLocaleString('en-GB', { timeZone: TZ, hour12: true, day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit', second: '2-digit' });

async function deleted(sock, id, byJid) {
  const store = stores.get(sock.sessionId);
  const rec = store?.get(id);
  if (!rec) return;
  store.delete(id); // also de-duplicates the two events WhatsApp can send for one delete
  try {
    const cfg = settings.get(sock.sessionId);
    if (!cfg.antidelete) return;
    await rec.ready;
    await deliver(sock, cfg, rec, byJid);
  } catch (e) { console.error(`[${sock.sessionId}] antidelete:`, e.message); }
  finally { rmFile(rec); }
}

async function deliver(sock, cfg, rec, byJid) {
  const to = cfg.antideleteDest === 'chat' ? rec.chat : num(sock.user.id) + '@s.whatsapp.net';
  const nc = { noChannel: true }; // plain message, without the "forwarded from channel" style
  const buf = rec.file && fs.existsSync(rec.file) ? fs.readFileSync(rec.file) : null;
  const cap = rec.caption || undefined;
  let sent;

  if (rec.kind === 'conversation' || rec.kind === 'extendedTextMessage') sent = await sock.sendMessage(to, { text: rec.text, ...nc });
  else if (rec.loc) sent = await sock.sendMessage(to, { location: rec.loc, ...nc });
  else if (rec.contacts) sent = await sock.sendMessage(to, { contacts: rec.contacts, ...nc });
  else if (buf) {
    if (rec.kind === 'imageMessage') sent = await sock.sendMessage(to, { image: buf, caption: cap, ...nc });
    else if (rec.kind === 'videoMessage' || rec.kind === 'ptvMessage') sent = await sock.sendMessage(to, { video: buf, caption: cap, gifPlayback: rec.gif, ...nc });
    else if (rec.kind === 'audioMessage') sent = await sock.sendMessage(to, { audio: buf, mimetype: rec.mimetype || 'audio/ogg; codecs=opus', ptt: rec.ptt, ...nc });
    else if (rec.kind === 'stickerMessage') sent = await sock.sendMessage(to, { sticker: buf, ...nc });
    else sent = await sock.sendMessage(to, { document: buf, mimetype: rec.mimetype || 'application/octet-stream', fileName: rec.fileName || 'file', caption: cap, ...nc });
  } else {
    sent = await sock.sendMessage(to, { text: `⚠️ _The deleted ${rec.label.toLowerCase()} could not be recovered${rec.note ? ' (' + rec.note + ')' : ''}._${rec.caption ? '\n\n' + rec.caption : ''}`, ...nc });
  }

  // details, sent as a reply to the recovered message
  let chatName = 'Private chat';
  if (rec.isGroup) { try { chatName = '👥 ' + (await sock.groupMetadata(rec.chat)).subject; } catch { chatName = '👥 Group'; } }
  const mentions = [rec.from];
  const lines = [
    '🗑️ *ANTI DELETE*', '',
    `👤 *From*    : ${rec.from ? '@' + num(rec.from) : 'Unknown'}${rec.name ? ' (' + rec.name + ')' : ''}`,
    `📱 *Number*  : ${rec.phone ? '+' + rec.phone : 'hidden by WhatsApp'}`,
    `💬 *Chat*    : ${chatName}`,
    `🕒 *Sent*    : ${when(rec.ts)}`,
    `🗑 *Deleted* : ${when(Date.now())}`,
    `📦 *Type*    : ${rec.label}${rec.viewOnce ? ' (view once)' : ''}`
  ];
  if (byJid && num(byJid) !== num(rec.from)) { lines.push(`🧹 *Deleted by* : @${num(byJid)}`); mentions.push(byJid); }
  lines.push('', cfg.footer);
  await sock.sendMessage(to, { text: lines.join('\n'), mentions: mentions.filter(Boolean), ...nc }, { quoted: sent });
}

// ───────── 3. events from bot.js ─────────
const REVOKE_STUB = 1; // WAMessageStubType.REVOKE

function onUpsert(sock, messages, type) {
  for (const m of messages || []) {
    const pm = m.message?.protocolMessage;
    if (pm && pm.type === 0 && pm.key?.id) { // some versions deliver the revoke as a message
      deleted(sock, pm.key.id, m.key.participant || (m.key.fromMe ? null : m.key.remoteJid)).catch(() => {});
    } else if (type === 'notify') {
      remember(sock, m).catch((e) => console.warn('[antidelete] remember:', e.message));
    }
  }
}

function onUpdate(sock, updates) {
  for (const u of updates || []) {
    const up = u.update || {};
    if (up.messageStubType !== REVOKE_STUB && !('message' in up && up.message === null)) continue;
    if (!u.key?.id || u.key.fromMe) continue;
    deleted(sock, u.key.id, up.key?.participant || u.key.participant || null).catch(() => {});
  }
}

// forget old messages
setInterval(() => {
  const limit = Date.now() - TTL;
  for (const store of stores.values())
    for (const [id, rec] of store) if (rec.ts < limit) { rmFile(rec); store.delete(id); }
}, 10 * 60 * 1000).unref();

// session removed / unlinked → forget everything it had
function forget(sid) {
  const store = stores.get(sid);
  if (store) for (const rec of store.values()) rmFile(rec);
  stores.delete(sid);
}

module.exports = { onUpsert, onUpdate, forget };
