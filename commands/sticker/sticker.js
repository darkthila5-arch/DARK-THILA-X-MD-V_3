// .sticker [pack | author]   (reply to / send with a photo, GIF or short video)
const mediaset = require('../../lib/mediaset');
const sticker = require('../../lib/sticker');

const MAX_SECONDS = 20;
module.exports = {
  name: 'sticker', aliases: ['s', 'stiker', 'tosticker'], desc: 'Make a sticker from a photo / video', usage: '.sticker [pack | author]',
  async run({ sock, m, jid, text, reply, s, prefix }) {
    const [packArg, authorArg] = String(text || '').split('|').map((x) => x.trim());
    const pack = packArg || s.botName, author = authorArg || s.ownerName || 'Sticker';

    const found = mediaset.findMedia(m, jid, 'image') || mediaset.findMedia(m, jid, 'video');
    if (!found) return reply(`🖼️ Reply to a photo / GIF / video (max ${MAX_SECONDS}s) with *${prefix}sticker*\nOptional name: *${prefix}sticker My pack | Me*`);
    if (found.type !== 'sticker' && Number(found.body?.seconds) > MAX_SECONDS) return reply(`⚠️ That video is too long (max ${MAX_SECONDS} seconds).`);

    await reply('⏳ Making your sticker…');
    const buf = await mediaset.download(sock, found);
    const out = found.type === 'sticker'
      ? sticker.withExif(buf, pack, author) // already a sticker: just put the new name on it
      : await sticker.make(buf, { animated: found.type === 'video' || /^(video\/|image\/gif)/.test(found.body?.mimetype || ''), pack, author });
    await sock.sendMessage(jid, { sticker: out }, { quoted: m });
  }
};
