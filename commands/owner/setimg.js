// .setimg  -> change the bot image (menu / alive card image)
//   • reply to a photo with   .setimg
//   • send a photo with the caption   .setimg
//   • .setimg <image link>
//   • .setimg remove          (back to no image)
const baileys = require('@whiskeysockets/baileys');
const pino = require('pino');
const settings = require('../../lib/settings');
const imgsave = require('../../lib/imgsave');

const logger = pino({ level: 'silent' });

async function download(sock, msg) {
  const opts = { logger, reuploadRequest: sock.updateMediaMessage };
  try { return await baileys.downloadMediaMessage(msg, 'buffer', {}, opts); }
  catch { return baileys.downloadMediaMessage(await sock.updateMediaMessage(msg), 'buffer', {}, opts); }
}

const isImage = (c) => c?.imageMessage || c?.stickerMessage || /^image\//.test(c?.documentMessage?.mimetype || '');

// the photo sent with the command, or the photo that was replied to
function findImageMessage(m, jid) {
  const c = baileys.normalizeMessageContent(m.message) || {};
  if (isImage(c)) return m;
  const ci = Object.values(c).find((v) => v && v.contextInfo)?.contextInfo;
  const q = baileys.normalizeMessageContent(ci?.quotedMessage);
  if (!isImage(q)) return null;
  return { key: { remoteJid: jid, id: ci.stanzaId, fromMe: false, participant: ci.participant }, message: q };
}

module.exports = {
  name: 'setimg', aliases: ['setbotimg', 'setimage', 'setbotimage'], desc: 'Change the bot image', usage: '.setimg (reply to a photo) | .setimg <link> | .setimg remove', owner: true,
  async run({ sock, m, jid, text, reply, prefix }) {
    const arg = text.trim();
    if (/^(remove|off|reset|clear|delete)$/i.test(arg)) {
      settings.set(sock.sessionId, { botImage: '' });
      return reply('✅ Bot image removed.');
    }

    let url;
    if (arg) {
      if (!/^https?:\/\//i.test(arg)) return reply(`Usage:\n• Reply to a photo with ${prefix}setimg\n• ${prefix}setimg <image link>\n• ${prefix}setimg remove`);
      try { url = await imgsave.fromUrl(arg); }
      catch (e) { return reply('❌ ' + e.message); }
    } else {
      const msg = findImageMessage(m, jid);
      if (!msg) return reply(`📷 Reply to a photo with *${prefix}setimg*, send a photo with the caption *${prefix}setimg*, or use *${prefix}setimg <image link>*.`);
      try { url = imgsave.saveBuffer(await download(sock, msg)); }
      catch (e) { return reply('❌ Could not use that image: ' + e.message); }
    }

    settings.set(sock.sessionId, { botImage: url });
    const img = settings.imageSource(url);
    if (img) await sock.sendMessage(jid, { ...img, caption: '✅ Bot image updated.' }, { quoted: m }).catch(() => reply('✅ Bot image updated.'));
    else reply('✅ Bot image updated.');
  }
};
