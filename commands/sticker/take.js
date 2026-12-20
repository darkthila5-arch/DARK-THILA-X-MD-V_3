// .take [pack | author]   (reply to a sticker) -> the same sticker with your pack name
const mediaset = require('../../lib/mediaset');
const sticker = require('../../lib/sticker');
module.exports = {
  name: 'take', aliases: ['steal', 'wm'], desc: 'Change the pack name of a sticker', usage: '.take [pack | author]',
  async run({ sock, m, jid, text, reply, s, prefix }) {
    const found = mediaset.findMedia(m, jid, 'image');
    if (!found || found.type !== 'sticker') return reply(`🏷️ Reply to a sticker with *${prefix}take My pack | Me*`);
    const [packArg, authorArg] = String(text || '').split('|').map((x) => x.trim());
    const out = sticker.withExif(await mediaset.download(sock, found), packArg || s.botName, authorArg || s.ownerName || 'Sticker');
    await sock.sendMessage(jid, { sticker: out }, { quoted: m });
  }
};
