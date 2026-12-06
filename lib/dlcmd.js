// Builds a download command: link -> "reply 1 / 2 / 3" menu -> video / audio / document
const media = require('./media');
const pending = require('./pending');
const { UserError } = media;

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
      const lines = [`${emoji} *${label} Downloader*`];
      if (title) lines.push(`🎬 ${title}`);
      if (src.author) lines.push(`👤 ${String(src.author).slice(0, 40)}`);
      lines.push('', '*Reply to this message with a number:*', '',
        '1️⃣  🎬 Video', '2️⃣  🎵 Audio (MP3)', '3️⃣  📁 Document (video file)', '', `_${s.footer}_`);
      const menu = await sock.sendMessage(jid, { text: lines.join('\n') }, { quoted: m });

      pending.set(sock, jid, senderKey, {
        menuId: menu.key.id,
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
