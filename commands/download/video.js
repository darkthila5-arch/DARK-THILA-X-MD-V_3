// .video <name or link>  ->  card with the video  ->  reply 1 = video, 2 = document
const { ytResolve } = require('../../lib/helpers');
const youtube = require('../../lib/youtube');
const media = require('../../lib/media');
const card = require('../../lib/choicecard');
const { UserError, safeName } = media;

module.exports = {
  name: 'video', aliases: ['ytmp4'], desc: 'YouTube video (video / document)', usage: '.video <name or link>',
  async run({ sock, jid, m, text, reply, s, prefix, senderKey }) {
    if (!text) return reply(`Usage: ${prefix}video <name or link>`);
    await reply('🔎 Searching...');
    const v = await youtube.details(await ytResolve(text));
    const title = safeName(v.title, 'video');

    const lines = ['🎬 *Video Downloader*', '━━━━━━━━━━━━━━━━━━',
      `🎞️ *Title* : ${title}`, v.duration ? `⏱ *Duration* : ${v.duration}` : null, `🔗 *Link* : ${v.url}`, '━━━━━━━━━━━━━━━━━━'].filter((x) => x !== null);

    // buttons ON: one card (HD preview + details + buttons). buttons OFF: the same card, "reply with a number".
    await card.show(sock, jid, m, s, senderKey, {
      lines, thumb: await card.hdThumb(v.url, v.thumb),
      options: [{ n: 1, title: '🎬 Video', short: 'Video' }, { n: 2, title: '📁 Document', short: 'Document' }],
      run: async (n) => {
        if (n !== 1 && n !== 2) return sock.sendMessage(jid, { text: 'Reply with 1 (video) or 2 (document).' }, { quoted: m });
        await sock.sendMessage(jid, { text: '⏳ Downloading… please wait' });
        try {
          const r = await youtube.fetchMedia(v.url, { audio: false });
          const caption = `🎬 ${title}\n\n${s.footer}`;
          if (n === 2) return await sock.sendMessage(jid, { document: r.buf, mimetype: r.mime, fileName: title + '.mp4', caption }, { quoted: m });
          return await sock.sendMessage(jid, { video: r.buf, mimetype: r.mime, caption }, { quoted: m });
        } catch (e) {
          if (!(e instanceof UserError)) console.error('[video] download', e.message);
          await sock.sendMessage(jid, { text: '❌ ' + (e instanceof UserError ? e.message : 'Download failed. Please try again later.') });
        }
      }
    });
  }
};
