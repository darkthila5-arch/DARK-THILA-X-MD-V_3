const sound = require('../../lib/soundsticker');

module.exports = {
  name: 'tovideo', aliases: ['tomp4'], desc: 'Sound sticker to video',
  async run({ sock, m, jid, s, reply, prefix }) {
    const mp4 = await sound.toVideo(m);
    if (!mp4) return reply(`🎬 Reply to a sound sticker with ${prefix}tovideo (one sent since the bot started).`);
    await sock.sendMessage(jid, { video: mp4, mimetype: 'video/mp4', caption: s.footer }, { quoted: m });
  }
};
