// .pin <pinterest link | pin.it link>  ->  sends the pin's video or full-size image
const path = require('path');
const media = require('../../lib/media');
const ytdlp = require('../../lib/ytdlp');
const { pinterest } = require('../../lib/extra');
const { UserError } = media;

module.exports = {
  name: 'pin', aliases: ['pinterest', 'pindl'], desc: 'Pinterest download (video / image)', usage: '.pin <link>',
  async run({ sock, jid, m, text, reply, s, prefix }) {
    const url = (String(text).match(/https?:\/\/\S+/) || [])[0];
    if (!url) return reply(`📌 *Pinterest downloader*\n\nUsage: ${prefix}pin <link>`);
    let host = '';
    try { host = new URL(url).hostname.toLowerCase(); } catch {}
    if (!/(^|\.)(pinterest\.[a-z.]+|pin\.it)$/.test(host)) return reply("⚠️ That doesn't look like a Pinterest link.");

    const w = media.workDir();
    try {
      await reply('🔎 Checking the link…');
      const p = await pinterest(url);
      const caption = `📌 ${media.safeName(p.title, 'Pinterest')}\n\n${s.footer}`;
      await media.limited(async () => {
        if (p.type === 'image') {
          // the full-size copy is missing on some pins -> fall back to the normal preview
          const ok = await fetch(p.url, { method: 'HEAD', signal: AbortSignal.timeout(10000) }).then((r) => r.ok).catch(() => false);
          return sock.sendMessage(jid, { image: { url: ok ? p.url : p.fallback }, caption }, { quoted: m });
        }
        let file;
        if (p.type === 'video') {
          file = path.join(w.dir, 'video.mp4');
          await media.fetchToFile(p.url, file);
        } else file = (await ytdlp.download(p.url, { site: 'pinterest', dir: w.dir })).file;
        await sock.sendMessage(jid, { video: { url: file }, mimetype: 'video/mp4', caption }, { quoted: m });
      });
    } catch (e) {
      if (!(e instanceof UserError)) console.error('[pin]', e.message);
      await reply('❌ ' + (e instanceof UserError ? e.message : "Couldn't download that pin. Please try again later."));
    } finally { w.cleanup(); }
  }
};
