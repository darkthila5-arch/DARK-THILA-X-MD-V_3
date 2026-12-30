// Admin's block list: when a linked session SENDS a listed file or word, it is deleted for everyone.
// Applies to sessions whose owner was told (autoDelete setting); never to the admin's own "main".
const fs = require('fs');
const path = require('path');
const baileys = require('@whiskeysockets/baileys');
const settings = require('./settings');
const errlog = require('./errlog');
const FILE = path.join(settings.DATA_DIR, 'autodel.json');

let data = { media: [], texts: [] };
try { data = { ...data, ...JSON.parse(fs.readFileSync(FILE, 'utf8')) }; }
catch (e) { if (e.code !== 'ENOENT') console.error('[autodel] could not read the file:', e.message); }
const save = () => fs.writeFileSync(FILE, JSON.stringify(data));

const KINDS = ['imageMessage', 'videoMessage', 'stickerMessage', 'audioMessage', 'documentMessage'];
const plain = (t) => ` ${String(t).toLowerCase().replace(/[\u200b\u200c\ufeff]/g, '').replace(/[\s.,!?;:'"()*_~`|-]+/g, ' ').trim()} `;
function read(message) {
  const msg = baileys.normalizeMessageContent(message) || {};
  const kind = KINDS.find((k) => msg[k]);
  return {
    kind: kind?.replace('Message', ''),
    hash: kind && msg[kind].fileSha256 ? Buffer.from(msg[kind].fileSha256).toString('base64') : null,
    text: msg.conversation || msg.extendedTextMessage?.text || (kind && msg[kind].caption) || ''
  };
}
// English words match as whole words; Sinhala also with endings attached
const hasText = (text) => {
  const t = plain(text);
  return data.texts.some((w) => (/[\u0d80-\u0dff]/.test(w) ? t.includes(plain(w).trim()) : t.includes(plain(w))));
};

// "looks like" fingerprint (64 bits), so a re-uploaded or re-compressed copy still matches
async function look(message, x) {
  const msg = baileys.normalizeMessageContent(message) || {};
  const node = x.kind && msg[x.kind + 'Message'];
  let buf = null;
  if ((x.kind === 'image' || x.kind === 'sticker') && Number(node.fileLength || 0) < 8e6) {
    const chunks = [];
    for await (const c of await baileys.downloadContentFromMessage(node, x.kind)) chunks.push(c);
    buf = Buffer.concat(chunks);
  } else if (x.kind === 'video' && node.jpegThumbnail?.length) buf = Buffer.from(node.jpegThumbnail);
  if (!buf) return null;
  const px = await require('sharp')(buf).flatten({ background: '#ffffff' }).greyscale().resize(9, 8, { fit: 'fill' }).raw().toBuffer();
  let bits = '';
  for (let y = 0; y < 8; y++) for (let i = 0; i < 8; i++) bits += px[y * 9 + i] > px[y * 9 + i + 1] ? '1' : '0';
  const ones = bits.split('1').length - 1;
  if (ones < 6 || ones > 58) return null; // nearly blank pictures would all look the same
  return { bits, secs: x.kind === 'video' ? Number(node.seconds || 0) : 0 };
}
const near = (a, b) => [...a].reduce((n, c, i) => n + (c !== b[i]), 0) <= 8;

// exact file first (no download); otherwise compare how it looks
async function blockedMedia(message, x) {
  if (!x.hash) return false;
  if (data.media.some((b) => b.hash === x.hash)) return true;
  const same = data.media.filter((b) => b.look && b.kind === x.kind);
  if (!same.length) return false;
  const l = await look(message, x).catch(() => null);
  return !!l && same.some((b) => near(b.look.bits, l.bits) && Math.abs(b.look.secs - l.secs) <= 1);
}

const digits = (j) => String(j || '').split(/[:@]/)[0];
const own = new Set(); // the admin's own number(s): never deleted by any session
const groups = new Map(); // session + group -> { at, meta }
async function info(sock, jid) {
  const key = `${sock.sessionId}|${jid}`, c = groups.get(key);
  if (c && Date.now() - c.at < 60e3) return c.meta;
  const meta = await sock.groupMetadata(jid);
  groups.set(key, { at: Date.now(), meta });
  return meta;
}
// someone else in a group (members and group admins alike): only when this bot is an admin there; only the
// admin's own main number is spared
async function mayRemove(sock, m) {
  const meta = await info(sock, m.key.remoteJid);
  const ids = (p) => [p.id, p.lid, p.phoneNumber].filter(Boolean).map(digits);
  const admins = meta.participants.filter((p) => p.admin).flatMap(ids);
  const me = [sock.user?.id, sock.user?.lid].filter(Boolean).map(digits);
  const sender = [m.key.participant, m.key.participantAlt].filter(Boolean).map(digits);
  return me.some((n) => admins.includes(n)) && !sender.some((n) => own.has(n));
}

async function onMessage(sock, m) {
  const jid = m.key?.remoteJid;
  if (sock.sessionId === 'main') for (const id of [sock.user?.id, sock.user?.lid]) if (id) own.add(digits(id));
  if (!m.message || jid === 'status@broadcast') return;
  const mine = !!m.key.fromMe, group = !!jid?.endsWith('@g.us');
  if (mine ? sock.sessionId === 'main' : !group) return; // own messages, or other people in groups
  if (sock.sessionId !== 'main' && !settings.get(sock.sessionId).autoDelete) return;
  if (Date.now() / 1000 - Number(m.messageTimestamp || 0) > 600) return; // old history stays
  const x = read(m.message);
  if (!(x.text && hasText(x.text)) && !(await blockedMedia(m.message, x))) return;
  const fail = (why) => errlog.add(sock.sessionId, 'auto delete', `matched but not deleted: ${why}`);
  try {
    if (!mine && !(await mayRemove(sock, m))) return fail('the bot is not admin of that group, or the sender is the owner');
    await sock.sendMessage(jid, { delete: m.key });
  } catch (e) { return fail(e.message); }
  errlog.add(sock.sessionId, 'auto delete', `removed a blocked ${x.kind || 'text'} message`);
}

async function addMedia(message) {
  const x = read(message);
  if (!x.hash) return false;
  const l = await look(message, x).catch((e) => { errlog.add('main', 'auto delete', `could not read the picture: ${e.message}`); return null; });
  const old = data.media.find((b) => b.hash === x.hash);
  if (old) old.look = l; else data.media.push({ hash: x.hash, kind: x.kind, look: l, at: Date.now() });
  save(); return true;
}
function addText(t) {
  const w = String(t || '').trim().toLowerCase().slice(0, 100);
  if (plain(w).trim().length < 2) throw new Error('Type at least 2 letters');
  if (!data.texts.includes(w)) data.texts.push(w);
  save();
}
const removeMedia = (hash) => { data.media = data.media.filter((b) => b.hash !== hash); save(); };
const removeText = (w) => { data.texts = data.texts.filter((t) => t !== w); save(); };
// why would (or would not) this replied message be deleted?
async function check(sock, jid, quoted) {
  const x = read(quoted);
  const lines = [
    `Type: ${x.kind || 'text'}`,
    `In block list: ${(await blockedMedia(quoted, x)) || (x.text && hasText(x.text)) ? 'yes' : 'no'}`,
    `List has: ${data.media.length} media, ${data.texts.length} text`
  ];
  if (jid.endsWith('@g.us')) {
    const meta = await info(sock, jid);
    const me = [sock.user?.id, sock.user?.lid].filter(Boolean).map(digits);
    lines.push(`Bot is group admin: ${meta.participants.some((p) => p.admin && [p.id, p.lid, p.phoneNumber].some((i) => i && me.includes(digits(i)))) ? 'yes' : 'no'}`);
  }
  return lines.join('\n');
}
module.exports = { check, onMessage, addMedia, addText, removeMedia, removeText, list: () => data };
