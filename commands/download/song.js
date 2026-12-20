// .song <name or link>  ->  card with the song  ->  reply 1 = audio, 2 = voice note, 3 = document
const fs = require('fs');
const path = require('path');
const { ytResolve } = require('../../lib/helpers');
const youtube = require('../../lib/youtube');
const media = require('../../lib/media');
const card = require('../../lib/choicecard');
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

    const lines = ['🎵 *Song Downloader*', '━━━━━━━━━━━━━━━━━━',
      `🎶 *Title* : ${title}`, v.duration ? `⏱ *Duration* : ${v.duration}` : null, `🔗 *Link* : ${v.url}`, '━━━━━━━━━━━━━━━━━━'].filter((x) => x !== null);

    // buttons ON: one card (HD preview + details + buttons). buttons OFF: the same card, "reply with a number".
    await card.show(sock, jid, m, s, senderKey, {
      lines, thumb: await card.hdThumb(v.url, v.thumb),
      options: [{ n: 1, title: '🎵 Audio (MP3)', short: 'Audio' }, { n: 2, title: '🎙️ Voice note', short: 'Voice note' }, { n: 3, title: '📁 Document', short: 'Document' }],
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
