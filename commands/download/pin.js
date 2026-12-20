// .pin <pinterest link | pin.it link>  ->  card (HD preview + details)  ->  image / video  or  document
const path = require('path');
const media = require('../../lib/media');
const ytdlp = require('../../lib/ytdlp');
const card = require('../../lib/choicecard');
const { pinterest } = require('../../lib/extra');
const { UserError } = media;

// real picture type from the bytes
function imgType(b) {
  if (b[0] === 0xff && b[1] === 0xd8) return { mime: 'image/jpeg', ext: '.jpg' };
  if (b[0] === 0x89 && b[1] === 0x50) return { mime: 'image/png', ext: '.png' };
  if (b.slice(0, 4).toString() === 'RIFF') return { mime: 'image/webp', ext: '.webp' };
  if (b.slice(0, 3).toString() === 'GIF') return { mime: 'image/gif', ext: '.gif' };
  return { mime: 'image/jpeg', ext: '.jpg' };
}

module.exports = {
  name: 'pin', aliases: ['pinterest', 'pindl'], desc: 'Pinterest download (image / video / document)', usage: '.pin <link>',
  async run({ sock, jid, m, text, reply, s, prefix, senderKey }) {
    const url = (String(text).match(/https?:\/\/\S+/) || [])[0];
    if (!url) return reply(`📌 *Pinterest downloader*\n\nUsage: ${prefix}pin <link>`);
    let host = '';
    try { host = new URL(url).hostname.toLowerCase(); } catch {}
    if (!/(^|\.)(pinterest\.[a-z.]+|pin\.it)$/.test(host)) return reply("⚠️ That doesn't look like a Pinterest link.");

    let p;
    try {
      await reply('🔎 Checking the link…');
      p = await pinterest(url);
    } catch (e) {
      if (!(e instanceof UserError)) console.error('[pin]', e.message);
      return reply('❌ ' + (e instanceof UserError ? e.message : "Couldn't read that pin. Please try again later."));
    }

    const title = media.safeName(p.title, 'Pinterest');
    const isImage = p.type === 'image';
    // the full-size picture (some pins have no "originals" copy -> the normal preview is used)
    const thumb = isImage ? await card.hdThumb(p.url, p.fallback) : await card.hdThumb(p.thumb);
    const lines = ['📌 *Pinterest Downloader*', '━━━━━━━━━━━━━━━━━━', `📍 *Title* : ${title}`, `🧩 *Type* : ${isImage ? 'Image' : 'Video'}`, `🔗 *Link* : ${url}`, '━━━━━━━━━━━━━━━━━━'];

    await card.show(sock, jid, m, s, senderKey, {
      lines, thumb,
      options: [isImage ? { n: 1, title: '🖼️ Image (HD)', short: 'Image' } : { n: 1, title: '🎬 Video', short: 'Video' }, { n: 2, title: '📁 Document', short: 'Document' }],
      run: async (n) => {
        if (n !== 1 && n !== 2) return sock.sendMessage(jid, { text: 'Reply with 1 or 2.' }, { quoted: m });
        await sock.sendMessage(jid, { text: '⏳ Downloading… please wait' });
        const w = media.workDir();
        const caption = `📌 ${title}\n\n${s.footer}`;
        try {
          await media.limited(async () => {
            if (isImage) {
              const buf = thumb || (await card.fetchImage(p.url, 20 * 1048576)) || (await card.fetchImage(p.fallback, 20 * 1048576));
              if (!buf) throw new UserError("Couldn't download that image.");
              if (n === 1) return sock.sendMessage(jid, { image: buf, caption }, { quoted: m });
              const t = imgType(buf);
              return sock.sendMessage(jid, { document: buf, mimetype: t.mime, fileName: title + t.ext, caption }, { quoted: m });
            }
            let file;
            if (p.type === 'video') { file = path.join(w.dir, 'video.mp4'); await media.fetchToFile(p.url, file); }
            else file = (await ytdlp.download(p.url, { site: 'pinterest', dir: w.dir })).file;
            if (n === 1) return sock.sendMessage(jid, { video: { url: file }, mimetype: 'video/mp4', caption }, { quoted: m });
            return sock.sendMessage(jid, { document: { url: file }, mimetype: 'video/mp4', fileName: title + '.mp4', caption }, { quoted: m });
          });
        } catch (e) {
          if (!(e instanceof UserError)) console.error('[pin] download', e.message);
          await sock.sendMessage(jid, { text: '❌ ' + (e instanceof UserError ? e.message : "Couldn't download that pin. Please try again later.") });
        } finally { w.cleanup(); }
      }
    });
  }
};
