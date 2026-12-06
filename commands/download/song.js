const { ytBuffer, ytResolve } = require('../../lib/helpers');
module.exports = {
  name: 'song', aliases: ['play', 'ytmp3'], desc: 'YouTube audio (name / link)',
  async run({ sock, jid, m, text, reply, s, prefix }) {
    if (!text) return reply(`Usage: ${prefix}song <name or link>`);
    await reply('🔎 Searching...');
    const v = await ytResolve(text);
    if (v.thumb)
      await sock.sendMessage(jid, { image: { url: v.thumb }, caption: `🎵 *${v.title}*\n⏱ ${v.duration || ''}\n\n⬇️ Downloading...\n\n${s.footer}` }, { quoted: m });
    const { buf, title } = await ytBuffer(v.url, { quality: 'highestaudio', filter: 'audioonly' });
    await sock.sendMessage(jid, { audio: buf, mimetype: 'audio/mp4', fileName: title + '.mp3' }, { quoted: m });
  }
};
