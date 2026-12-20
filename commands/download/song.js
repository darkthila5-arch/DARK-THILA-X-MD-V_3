// .song <name or link>  ->  card with the song  ->  reply 1 = audio, 2 = voice note, 3 = document
const fs = require('fs');
const path = require('path');
const { ytResolve } = require('../../lib/helpers');
const youtube = require('../../lib/youtube');
const media = require('../../lib/media');
const pending = require('../../lib/pending');
const buttons = require('../../lib/buttons');
const { UserError, safeName } = media;

// any audio -> WhatsApp voice note (ogg / opus). null when ffmpeg is not available.
async function toVoice(buf, dir) {
  const ff = media.ffmpegPath();
  if (!ff) return null;
  const input = path.join(dir, 'in.bin'), out = path.join(dir, 'voice.ogg');
  fs.writeFileSync(input, buf);
  await media.exec(ff, ['-y', '-i', input, '-vn', '-c:a', 'libopus', '-b:a', '64k', '-ac', '1', '-ar', '48000', '-f', 'ogg', out], { timeoutMs: 180000 });
  return fs.readFileSync(out);
}

module.exports = {
  name: 'song', aliases: ['play', 'ytmp3'], desc: 'YouTube song (audio / voice note / document)', usage: '.song <name or link>',
  async run({ sock, jid, m, text, reply, s, prefix, senderKey }) {
    if (!text) return reply(`Usage: ${prefix}song <name or link>`);
    await reply('🔎 Searching...');
    const v = await youtube.details(await ytResolve(text));
    const title = safeName(v.title, 'song');

    const caption = ['🎵 *Song Downloader*', '━━━━━━━━━━━━━━━━━━',
      `🎶 *Title* : ${title}`, v.duration ? `⏱ *Duration* : ${v.duration}` : null, `🔗 *Link* : ${v.url}`, '━━━━━━━━━━━━━━━━━━',
      '*Reply to this message with a number:*', '', '1️⃣  🎵 Audio (MP3)', '2️⃣  🎙️ Voice note', '3️⃣  📁 Document', '', `_${s.footer}_`]
      .filter((x) => x !== null).join('\n');

    let menu;
    try { menu = v.thumb ? await sock.sendMessage(jid, { image: { url: v.thumb }, caption }, { quoted: m }) : null; } catch (e) { console.warn('[song] card image failed:', e.message); }
    if (!menu) menu = await sock.sendMessage(jid, { text: caption }, { quoted: m });

    let tapMenu; // tappable buttons under the card (typing 1 / 2 / 3 still works)
    if (s.buttons) {
      try {
        tapMenu = await buttons.sendList(sock, jid, { text: 'Choose a format', footer: s.footer, buttonText: 'Download', section: 'Format',
          rows: [{ title: '🎵 Audio', rowId: '1' }, { title: '🎙️ Voice note', rowId: '2' }, { title: '📁 Document', rowId: '3' }] }, m);
      } catch (e) { console.warn('[song] buttons failed:', e.message); }
    }

    pending.set(sock, jid, senderKey, {
      menuId: menu.key.id,
      buttonId: tapMenu?.key.id,
      run: async (n) => {
        await sock.sendMessage(jid, { text: '⏳ Downloading… please wait' });
        const w = media.workDir();
        try {
          const r = await youtube.fetchMedia(v.url, { audio: true });
          const fileName = title + (r.ext === '.m4a' ? '.m4a' : '.mp3');
          if (n === 2) {
            let voice = null;
            try { voice = await toVoice(r.buf, w.dir); } catch (e) { console.warn('[song] voice conversion failed:', e.message); }
            if (voice) return await sock.sendMessage(jid, { audio: voice, mimetype: 'audio/ogg; codecs=opus', ptt: true }, { quoted: m });
            await sock.sendMessage(jid, { text: "⚠️ Couldn't make a voice note here, sending it as audio." });
            return await sock.sendMessage(jid, { audio: r.buf, mimetype: r.mime, fileName }, { quoted: m });
          }
          if (n === 3) return await sock.sendMessage(jid, { document: r.buf, mimetype: r.mime, fileName, caption: `🎵 ${title}\n\n${s.footer}` }, { quoted: m });
          return await sock.sendMessage(jid, { audio: r.buf, mimetype: r.mime, fileName }, { quoted: m });
        } catch (e) {
          if (!(e instanceof UserError)) console.error('[song] download', e.message);
          await sock.sendMessage(jid, { text: '❌ ' + (e instanceof UserError ? e.message : 'Download failed. Please try again later.') });
        } finally { w.cleanup(); }
      }
    });
  }
};
