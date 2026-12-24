// Sound stickers (.ssticker) and sound sticker -> video (.tovideo). Needs Baileys 7.3+, ffmpeg and sharp.
const fs = require('fs');
const path = require('path');
const baileys = require('@whiskeysockets/baileys');
const media = require('./media');
const sticker = require('./sticker');

const SECONDS = 8;
const waiting = new Map(); // session|chat|sender -> { webp, until } (silent video waiting for its sound)
const seen = new Map();    // message id -> sound sticker (a reply's quoted copy has no sound)

const keyOf = (sock, m) => `${sock.sessionId}|${m.key.remoteJid}|${m.key.fromMe ? 'me' : m.key.participant || m.key.remoteJid}`;
const content = (m) => baileys.normalizeMessageContent(m.message) || {};
const quoted = (m) => {
  const ctx = Object.values(content(m)).find((v) => v?.contextInfo)?.contextInfo;
  return { id: ctx?.stanzaId, msg: baileys.normalizeMessageContent(ctx?.quotedMessage) || {} };
};
async function download(node, type) {
  if (Number(node.fileLength || 0) > 20e6) throw new media.UserError('That file is too big (max 20 MB).');
  const chunks = [];
  for await (const c of await baileys.downloadContentFromMessage(node, type)) chunks.push(c);
  return Buffer.concat(chunks);
}
function remember(id, st) {
  if (!id || !st?.audioMessage) return;
  seen.set(id, st);
  if (seen.size > 300) seen.delete(seen.keys().next().value);
}

// runs ffmpeg in a temp folder: files = { name: buffer }, returns the output file (null if ffmpeg fails)
async function ff(files, args, out) {
  const bin = media.ffmpegPath();
  if (!bin) throw new media.UserError('ffmpeg is not available on this server.');
  const w = media.workDir();
  try {
    for (const [n, b] of Object.entries(files)) fs.writeFileSync(path.join(w.dir, n), b);
    const at = (a) => (a in files || a === out ? path.join(w.dir, a) : a);
    try { await media.exec(bin, ['-y', ...args.map(at), at(out)], { timeoutMs: 120000 }); }
    catch (e) { console.warn('[soundsticker]', e.message); return null; }
    return fs.readFileSync(path.join(w.dir, out));
  } finally { w.cleanup(); }
}
const soundOf = (buf) => ff({ in: buf }, ['-i', 'in', '-t', String(SECONDS), '-vn', '-ac', '1', '-c:a', 'libopus', '-b:a', '48k'], 'a.ogg');

async function send(sock, m, webp, audio) {
  const sent = await sock.sendMessage(m.key.remoteJid, { sticker: webp, sound: audio, isAnimated: webp.includes('ANIM') }, { quoted: m });
  remember(sent?.key?.id, baileys.normalizeMessageContent(sent?.message)?.stickerMessage);
}

// .ssticker on a video (with or without sound) or a photo
async function make(sock, m, s) {
  const own = content(m), q = quoted(m).msg;
  const video = own.videoMessage || q.videoMessage, image = own.imageMessage || q.imageMessage;
  if (!video && !image) return false;
  if (video && Number(video.seconds) > 20) throw new media.UserError('That video is too long (max 20 seconds).');
  const buf = await download(video || image, video ? 'video' : 'image');
  const webp = await sticker.make(buf, { animated: !!video, fast: true, pack: s.botName, author: s.ownerName || 'Sticker' });
  const audio = video && await soundOf(buf);
  if (audio?.length > 1000) await send(sock, m, webp, audio);
  else {
    waiting.set(keyOf(sock, m), { webp, until: Date.now() + 120000 });
    await sock.sendMessage(m.key.remoteJid, { text: '🎵 There is no sound in that. Send the audio or voice note now (within 2 minutes).' }, { quoted: m });
  }
  return true;
}

// called for every incoming message: keeps sound stickers, and takes the awaited audio
async function onMessage(sock, m) {
  const msg = content(m);
  remember(m.key.id, msg.stickerMessage);
  const k = keyOf(sock, m), w = waiting.get(k);
  if (!w || !msg.audioMessage) return;
  waiting.delete(k);
  if (Date.now() > w.until) return;
  const audio = await soundOf(await download(msg.audioMessage, 'audio'));
  if (!audio) return sock.sendMessage(m.key.remoteJid, { text: '❌ I could not read that audio.' }, { quoted: m });
  await send(sock, m, w.webp, audio);
}

// sound sticker -> mp4 (null if the reply is not to a sound sticker this bot has seen)
async function toVideo(m) {
  const q = quoted(m);
  const st = q.msg.stickerMessage?.audioMessage ? q.msg.stickerMessage : seen.get(q.id);
  if (!st) return null;
  const webp = await download(st, 'sticker'), audio = await download(st.audioMessage, 'audio');
  // ffmpeg cannot read animated WebP, so sharp turns the picture into a GIF first
  const gif = await require('sharp')(webp, { animated: true }).flatten({ background: '#000000' }).gif({ loop: 0 }).toBuffer();
  const loop = st.isAnimated ? ['-ignore_loop', '0'] : ['-loop', '1'];
  const mp4 = await ff({ 'p.gif': gif, a: audio }, [...(st.isAnimated ? loop : []), '-i', 'p.gif', '-i', 'a', '-shortest', '-t', '30',
    '-vf', 'scale=trunc(iw/2)*2:trunc(ih/2)*2,format=yuv420p', '-c:v', 'libx264', '-c:a', 'aac', '-movflags', 'faststart'], 'o.mp4');
  if (!mp4) throw new media.UserError('Could not convert that sticker.');
  return mp4;
}
module.exports = { make, onMessage, toVideo };
