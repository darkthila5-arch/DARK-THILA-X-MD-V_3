// .setimg  -> change the bot image of THIS session (menu / alive card image)
//   • reply to a photo with   .setimg
//   • send a photo with the caption   .setimg
//   • .setimg <image link>
//   • .setimg remove          (back to no image)
// Every session (linked number) has its own image – changing it here never touches another session.
const baileys = require('@whiskeysockets/baileys');
const pino = require('pino');
const settings = require('../../lib/settings');
const imgsave = require('../../lib/imgsave');

const logger = pino({ level: 'silent' });
const imageOf = (c) => c?.imageMessage || c?.stickerMessage || (/^image\//.test(c?.documentMessage?.mimetype || '') ? c.documentMessage : null);

// the photo sent with the command, or the photo that was replied to
function findImage(m, jid) {
  const c = baileys.normalizeMessageContent(m.message) || {};
  if (imageOf(c)) return { msg: m, body: imageOf(c), own: true };
  const ci = Object.values(c).find((v) => v && v.contextInfo)?.contextInfo;
  const q = baileys.normalizeMessageContent(ci?.quotedMessage);
  if (!imageOf(q)) return null;
  return { msg: { key: { remoteJid: jid, id: ci.stanzaId, fromMe: false, participant: ci.participant }, message: ci.quotedMessage }, body: imageOf(q), own: false };
}

async function download(sock, { msg, body }) {
  const opts = { logger, reuploadRequest: sock.updateMediaMessage };
  const tries = [
    () => baileys.downloadMediaMessage(msg, 'buffer', {}, opts),
    async () => baileys.downloadMediaMessage(await sock.updateMediaMessage(msg), 'buffer', {}, opts),
    async () => { // raw stream from the media fields
      const kind = body.mimetype && !/sticker/.test(body.mimetype) && !msg.message.imageMessage && !msg.message.stickerMessage ? 'document' : (msg.message.stickerMessage ? 'sticker' : 'image');
      const stream = await baileys.downloadContentFromMessage(body, kind, {});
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

module.exports = {
  name: 'setimg', aliases: ['setbotimg', 'setimage', 'setbotimage'], desc: 'Change the bot image', usage: '.setimg (reply to a photo) | .setimg <link> | .setimg remove', owner: true,
  async run({ sock, m, jid, text, reply, prefix }) {
    const sid = sock.sessionId;
    const arg = text.trim();
    if (/^(remove|off|reset|clear|delete)$/i.test(arg)) {
      settings.set(sid, { botImage: '' });
      return reply('✅ Bot image removed – the default DARK THILA X MD image is used now.');
    }

    let url;
    if (arg) {
      if (!/^https?:\/\//i.test(arg)) return reply(`Usage:\n• Reply to a photo with ${prefix}setimg\n• ${prefix}setimg <image link>\n• ${prefix}setimg remove`);
      try { url = await imgsave.fromUrl(arg); }
      catch (e) { return reply('❌ ' + e.message); }
    } else {
      const found = findImage(m, jid);
      if (!found) return reply(`📷 Reply to a photo with *${prefix}setimg*, send a photo with the caption *${prefix}setimg*, or use *${prefix}setimg <image link>*.`);
      try { url = imgsave.saveBuffer(await download(sock, found)); }
      catch (e) {
        console.warn(`[${sid}] setimg failed:`, e.message);
        return reply(`❌ Could not get that image (${e.message}).\n${found.own ? '' : `Try sending the photo again with the caption *${prefix}setimg*, or use *${prefix}setimg <image link>*.`}`.trim());
      }
    }

    settings.set(sid, { botImage: url });
    console.log(`[${sid}] bot image changed -> ${url}`);
    const img = settings.imageSource(url);
    if (img) await sock.sendMessage(jid, { ...img, caption: '✅ Bot image updated for this session.' }, { quoted: m }).catch(() => reply('✅ Bot image updated.'));
    else reply('✅ Bot image updated.');
  }
};
