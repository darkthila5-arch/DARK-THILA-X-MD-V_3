const { ytResolve } = require('../../lib/helpers');
const youtube = require('../../lib/youtube');
const { safeName } = require('../../lib/media');
module.exports = {
  name: 'song', aliases: ['play', 'ytmp3'], desc: 'YouTube audio (name / link)',
  async run({ sock, jid, m, text, reply, s, prefix }) {
    if (!text) return reply(`Usage: ${prefix}song <name or link>`);
    await reply('🔎 Searching...');
    const v = await youtube.details(await ytResolve(text));
    if (v.thumb)
      await sock.sendMessage(jid, { image: { url: v.thumb }, caption: `🎵 *${v.title}*\n⏱ ${v.duration || ''}\n\n⬇️ Downloading...\n\n${s.footer}` }, { quoted: m });
    const r = await youtube.fetchMedia(v.url, { audio: true });
    await sock.sendMessage(jid, { audio: r.buf, mimetype: r.mime, fileName: safeName(v.title, 'song') + (r.ext === '.m4a' ? '.m4a' : '.mp3') }, { quoted: m });
  }
};
