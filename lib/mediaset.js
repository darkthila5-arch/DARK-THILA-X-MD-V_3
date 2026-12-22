// Shared code for the "change this media" owner commands:
//   .setmenuimg   .setaliveimg   .setalivevoice   .setalivevideo
// Every session (linked number) has its own files/settings – changing one never touches another session.
//   • reply to a photo / voice note / video with the command
//   • send the file with the command as caption
//   • <command> <direct link>
//   • <command> remove
const baileys = require('@whiskeysockets/baileys');
const pino = require('pino');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const settings = require('./settings');
const imgsave = require('./imgsave');
const aliveMedia = require('./aliveMedia');

const logger = pino({ level: 'silent' });
const MAX_BYTES = 16 * 1024 * 1024; // same limit as the web upload

const mimeOf = (d, re) => (re.test(d?.mimetype || '') ? d : null);
// what a message holds for each kind: [downloadType, body]
const PICK = {
  image: (c) => (c?.imageMessage ? ['image', c.imageMessage] : c?.stickerMessage ? ['sticker', c.stickerMessage]
    : (mimeOf(c?.documentMessage, /^image\//) ? ['document', c.documentMessage] : null)),
  audio: (c) => (c?.audioMessage ? ['audio', c.audioMessage]
    : (mimeOf(c?.documentMessage, /^audio\//) ? ['document', c.documentMessage] : null)),
  video: (c) => (c?.videoMessage ? ['video', c.videoMessage] : c?.ptvMessage ? ['video', c.ptvMessage]
    : (mimeOf(c?.documentMessage, /^video\//) ? ['document', c.documentMessage] : null))
};

// the file sent with the command, or the file that was replied to
function findMedia(m, jid, kind) {
  const c = baileys.normalizeMessageContent(m.message) || {};
  const own = PICK[kind](c);
  if (own) return { msg: m, type: own[0], body: own[1], own: true };
  const ci = Object.values(c).find((v) => v && v.contextInfo)?.contextInfo;
  const q = baileys.normalizeMessageContent(ci?.quotedMessage);
  const hit = q && PICK[kind](q);
  if (!hit) return null;
  return { msg: { key: { remoteJid: jid, id: ci.stanzaId, fromMe: false, participant: ci.participant }, message: ci.quotedMessage }, type: hit[0], body: hit[1], own: false };
}

async function download(sock, { msg, type, body }) {
  const opts = { logger, reuploadRequest: sock.updateMediaMessage };
  const tries = [
    () => baileys.downloadMediaMessage(msg, 'buffer', {}, opts),
    async () => baileys.downloadMediaMessage(await sock.updateMediaMessage(msg), 'buffer', {}, opts),
    async () => { // raw stream from the media fields
      const stream = await baileys.downloadContentFromMessage(body, type, {});
      const chunks = []; for await (const ch of stream) chunks.push(ch);
      return Buffer.concat(chunks);
    }
  ];
  let last;
  for (const t of tries) {
    try { const buf = await t(); if (buf?.length) return buf; last = new Error('empty file'); } catch (e) { last = e; }
  }
  throw last;
}

// keeps the file in the uploads folder (same place the web Settings page uses) and returns "/media/<file>"
function saveBuffer(kind, buf) {
  if (kind === 'image') return imgsave.saveBuffer(buf);
  if (!buf || !buf.length) throw new Error('Empty file');
  if (buf.length > MAX_BYTES) throw new Error('File is too big (max 16MB)');
  const t = buf.length >= 12 ? aliveMedia.detect(buf) : null; // real type from the bytes, never from the name
  if (!t || !t.kinds.includes(kind)) throw new Error(kind === 'audio' ? 'Not supported. Use a voice note or an mp3 / ogg / m4a / wav file.' : 'Not supported. Use a normal video (mp4).');
  const file = `${Date.now()}-${crypto.randomBytes(4).toString('hex')}.${t.ext}`;
  fs.writeFileSync(path.join(settings.UPLOAD_DIR, file), buf);
  return '/media/' + file;
}

async function fromLink(kind, link) {
  if (kind === 'image') return imgsave.fromUrl(link);
  const res = await imgsave.get(link);
  return saveBuffer(kind, res.buf);
}

function makeCommand({ name, aliases = [], desc, key, kind, label, what }) {
  const usage = (p) => [`${what} Use:`, `• Reply to ${kind === 'image' ? 'a photo' : kind === 'audio' ? 'a voice note / audio' : 'a video'} with *${p}${name}*`,
    `• Send it with the caption *${p}${name}*`, `• *${p}${name} <direct link>*`, `• *${p}${name} remove*`].join('\n');
  return {
    name, aliases, desc, usage: `.${name} (reply to ${kind === 'image' ? 'a photo' : kind === 'audio' ? 'a voice note' : 'a video'}) | .${name} <link> | .${name} remove`, owner: true,
    async run({ sock, m, jid, text, reply, prefix }) {
      const sid = sock.sessionId;
      const arg = String(text || '').trim();
      if (/^(remove|off|reset|clear|delete)$/i.test(arg)) {
        settings.set(sid, { [key]: '' });
        return reply(`✅ ${label} removed.` + (kind === 'image' ? ' The bot image is used instead.' : ''));
      }
      let url;
      try {
        if (arg) {
          if (!/^https?:\/\//i.test(arg)) return reply(usage(prefix));
          url = await fromLink(kind, arg);
        } else {
          const found = findMedia(m, jid, kind);
          if (!found) return reply(usage(prefix));
          try { url = saveBuffer(kind, await download(sock, found)); }
          catch (e) {
            console.warn(`[${sid}] ${name} failed:`, e.message);
            return reply(`❌ Could not use that file (${e.message}).${found.own ? '' : `\nTry sending the file again with the caption *${prefix}${name}*, or use *${prefix}${name} <link>*.`}`);
          }
        }
      } catch (e) { return reply('❌ ' + e.message); }

      settings.set(sid, { [key]: url });
      console.log(`[${sid}] ${key} changed -> ${url}`);
      // show the result right away (the same way .alive / .menu will send it)
      try {
        if (kind === 'image') {
          const img = settings.imageSource(url);
          return sock.sendMessage(jid, { ...img, caption: `✅ ${label} updated for this session.` }, { quoted: m });
        }
        await reply(`✅ ${label} updated for this session. Preview 👇`);
        const buf = await aliveMedia.prepare(url, kind);
        return sock.sendMessage(jid, kind === 'audio' ? { audio: buf, mimetype: 'audio/ogg; codecs=opus', ptt: true } : { video: buf, mimetype: 'video/mp4', ptv: true });
      } catch (e) {
        console.warn(`[${sid}] ${name} preview:`, e.message);
        return reply(`✅ ${label} updated.${kind === 'image' ? '' : ' (preview not possible here – it will be sent with .alive)'}`);
      }
    }
  };
}

module.exports = { makeCommand, findMedia, download, saveBuffer };
