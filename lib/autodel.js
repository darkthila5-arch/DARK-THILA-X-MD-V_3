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

async function onMessage(sock, m) {
  if (sock.sessionId === 'main' || !m.key?.fromMe || !m.message || m.key.remoteJid === 'status@broadcast') return;
  if (!settings.get(sock.sessionId).autoDelete) return;
  if (Date.now() / 1000 - Number(m.messageTimestamp || 0) > 600) return; // old history stays
  const x = read(m.message);
  if (!(x.hash && data.media.some((b) => b.hash === x.hash)) && !(x.text && hasText(x.text))) return;
  await sock.sendMessage(m.key.remoteJid, { delete: m.key });
  errlog.add(sock.sessionId, 'auto delete', `removed a blocked ${x.kind || 'text'} message`);
}

function addMedia(message) {
  const x = read(message);
  if (!x.hash) return false;
  if (!data.media.some((b) => b.hash === x.hash)) data.media.push({ hash: x.hash, kind: x.kind, at: Date.now() });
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
module.exports = { onMessage, addMedia, addText, removeMedia, removeText, list: () => data };
