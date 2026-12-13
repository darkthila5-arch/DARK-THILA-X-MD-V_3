// Builds a download command: link -> "reply 1 / 2 / 3" menu -> video / audio / document
const media = require('./media');
const pending = require('./pending');
const buttons = require('./buttons');
const { UserError } = media;

const fmtDur = (n) => {
  n = Math.round(Number(n) || 0);
  const h = Math.floor(n / 3600), m = Math.floor((n % 3600) / 60), s = n % 60;
  return (h ? h + ':' + String(m).padStart(2, '0') : m) + ':' + String(s).padStart(2, '0');
};

// download the preview picture ourselves (CDN links often need a browser User-Agent); null if it can't be fetched
async function thumbBuffer(url) {
  if (!url || !/^https?:\/\//i.test(url)) return null;
  try {
    const r = await fetch(url, { headers: { 'user-agent': media.UA }, redirect: 'follow', signal: AbortSignal.timeout(10000) });
    if (!r.ok) return null;
    const buf = Buffer.from(await r.arrayBuffer());
    return buf.length > 0 && buf.length < 5 * 1024 * 1024 ? buf : null;
  } catch { return null; }
}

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
      lines.push(`🔗 *Link* : ${url}`, '━━━━━━━━━━━━━━━━━━', '*Reply to this message with a number:*', '',
        '1️⃣  🎬 Video', '2️⃣  🎵 Audio (MP3)', '3️⃣  📁 Document (video file)', '', `_${s.footer}_`);
      const caption = lines.join('\n');

      // detail card = preview image + details (falls back to plain text when there is no preview)
      const thumb = await thumbBuffer(src.thumb);
      let menu;
      try { menu = thumb ? await sock.sendMessage(jid, { image: thumb, caption }, { quoted: m }) : null; } catch (e) { console.warn(`[${name}] card image failed:`, e.message); }
      if (!menu) menu = await sock.sendMessage(jid, { text: caption }, { quoted: m });

      let tapMenu; // extra tappable buttons under the card (typing 1 / 2 / 3 still works)
      if (s.buttons) {
        try {
          tapMenu = await buttons.sendList(sock, jid, { text: 'Choose a format', footer: s.footer, buttonText: 'Download', section: 'Format',
            rows: [{ title: '🎬 Video', rowId: '1' }, { title: '🎵 Audio', rowId: '2' }, { title: '📁 Document', rowId: '3' }] }, m);
        } catch (e) { console.warn(`[${name}] buttons failed:`, e.message); }
      }

      pending.set(sock, jid, senderKey, {
        menuId: menu.key.id,
        buttonId: tapMenu?.key.id,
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
