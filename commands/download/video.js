const { ytResolve } = require('../../lib/helpers');
const youtube = require('../../lib/youtube');
module.exports = {
  name: 'video', aliases: ['ytmp4'], desc: 'YouTube video (name / link)',
  async run({ sock, jid, m, text, reply, s, prefix }) {
    if (!text) return reply(`Usage: ${prefix}video <name or link>`);
    await reply('🔎 Searching...');
    const v = await youtube.details(await ytResolve(text));
    if (v.thumb)
      await sock.sendMessage(jid, { image: { url: v.thumb }, caption: `🎬 *${v.title}*\n⏱ ${v.duration || ''}\n\n⬇️ Downloading...\n\n${s.footer}` }, { quoted: m });
    const r = await youtube.fetchMedia(v.url, { audio: false });
    await sock.sendMessage(jid, { video: r.buf, mimetype: r.mime, caption: `🎬 *${v.title || 'Video'}*\n\n${s.footer}` }, { quoted: m });
  }
};
