const { ytBuffer, ytResolve } = require('../../lib/helpers');
module.exports = {
  name: 'video', aliases: ['ytmp4'], desc: 'YouTube video (name / link)',
  async run({ sock, jid, m, text, reply, s, prefix }) {
    if (!text) return reply(`Usage: ${prefix}video <name or link>`);
    await reply('🔎 Searching...');
    const v = await ytResolve(text);
    if (v.thumb)
      await sock.sendMessage(jid, { image: { url: v.thumb }, caption: `🎬 *${v.title}*\n⏱ ${v.duration || ''}\n\n⬇️ Downloading...\n\n${s.footer}` }, { quoted: m });
    const { buf, title } = await ytBuffer(v.url, { quality: '18' });
    await sock.sendMessage(jid, { video: buf, caption: `🎬 *${title}*\n\n${s.footer}` }, { quoted: m });
  }
};
