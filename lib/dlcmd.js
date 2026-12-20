// Builds a download command: link -> "reply 1 / 2 / 3" menu -> video / audio / document
const media = require('./media');
const card = require('./choicecard');
const { UserError } = media;

const fmtDur = (n) => {
  n = Math.round(Number(n) || 0);
  const h = Math.floor(n / 3600), m = Math.floor((n % 3600) / 60), s = n % 60;
  return (h ? h + ':' + String(m).padStart(2, '0') : m) + ':' + String(s).padStart(2, '0');
};

module.exports = function makeDownloader({ name, aliases = [], desc, label, emoji, hosts, resolve }) {
  return {
    name, aliases, desc, usage: `.${name} <link>`,

    async run({ sock, jid, m, text, reply, s, prefix, senderKey }) {
      const url = (String(text).match(/https?:\/\/\S+/) || [])[0];
      if (!url) return reply(`${emoji} *${label} downloader*\n\nUsage: ${prefix}${name} <link>`);
      let host = '';
      try { host = new URL(url).hostname.toLowerCase(); } catch {}
      if (!hosts.test(host)) return reply(`⚠️ That doesn't look like a valid ${label} link.`);

      let src;
      try {
        await reply('🔎 Checking the link…');
        src = await resolve(url);
      } catch (e) {
        if (!(e instanceof UserError)) console.error(`[${name}] resolve`, e.message);
        return reply('❌ ' + (e instanceof UserError ? e.message : "Couldn't fetch that link. Please try again later."));
      }

      const title = media.safeName(src.title, '');
      const lines = [`${emoji} *${label} Downloader*`, '━━━━━━━━━━━━━━━━━━'];
      if (title) lines.push(`🎬 *Title* : ${title}`);
      if (src.author) lines.push(`👤 *By* : ${String(src.author).slice(0, 40)}`);
      if (src.duration) lines.push(`⏱ *Duration* : ${fmtDur(src.duration)}`);
      lines.push(`🔗 *Link* : ${url}`, '━━━━━━━━━━━━━━━━━━');

      // buttons ON: one card (HD preview + details + buttons). buttons OFF: the same card, "reply with a number".
      await card.show(sock, jid, m, s, senderKey, {
        lines, thumb: await card.hdThumb(src.thumb, url),
        options: [{ n: 1, title: '🎬 Video', short: 'Video' }, { n: 2, title: '🎵 Audio (MP3)', short: 'Audio' }, { n: 3, title: '📁 Document', short: 'Document' }],
        run: async (n) => {
          await sock.sendMessage(jid, { text: '⏳ Downloading… please wait' });
          const w = media.workDir();
          try {
            await media.limited(async () => {
              const caption = `${emoji} ${title || label}\n\n${s.footer}`;
              if (n === 2) {
                const a = await src.getAudio(w.dir);
                await sock.sendMessage(jid, { audio: { url: a.file }, mimetype: a.mime, fileName: media.safeName(title, 'audio') + '.mp3' });
              } else {
                const v = await src.getVideo(w.dir);
                if (n === 1) await sock.sendMessage(jid, { video: { url: v.file }, mimetype: v.mime, caption });
                else await sock.sendMessage(jid, { document: { url: v.file }, mimetype: v.mime, fileName: media.safeName(title, 'video') + '.mp4', caption });
              }
            });
          } catch (e) {
            if (!(e instanceof UserError)) console.error(`[${name}] download`, e.message);
            await sock.sendMessage(jid, { text: '❌ ' + (e instanceof UserError ? e.message : 'Download failed. Please try again later.') });
          } finally { w.cleanup(); }
        }
      });
    }
  };
};
