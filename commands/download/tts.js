// .tts <search>  ->  top 3 TikTok results, reply 1 / 2 / 3 to get the video
const media = require('../../lib/media');
const pending = require('../../lib/pending');
const { tiktokSearch } = require('../../lib/extra');
const { UserError } = media;

module.exports = {
  name: 'tts', aliases: ['tiktoksearch', 'ttsearch'], desc: 'TikTok search (reply 1-3 to download)', usage: '.tts <search>',
  async run({ sock, jid, m, text, reply, s, prefix, senderKey }) {
    if (!text) return reply(`🎵 *TikTok search*\n\nUsage: ${prefix}tts <search>`);
    let list;
    try { await reply('🔎 Searching TikTok…'); list = await tiktokSearch(text, 3); }
    catch (e) { if (!(e instanceof UserError)) console.error('[tts]', e.message); return reply('❌ ' + (e instanceof UserError ? e.message : 'TikTok search failed. Try again later.')); }

    const nums = ['1️⃣', '2️⃣', '3️⃣'];
    const body = list.map((v, i) => `${nums[i]} ${media.safeName(v.title, 'TikTok video').slice(0, 70)}\n     👤 ${v.author || '-'}${v.duration ? '  ⏱ ' + v.duration + 's' : ''}`).join('\n\n');
    const menu = await sock.sendMessage(jid, { text: `🎵 *TikTok results for* _${text}_\n\n${body}\n\n*Reply to this message with 1, 2 or 3*\n\n_${s.footer}_` }, { quoted: m });

    pending.set(sock, jid, senderKey, {
      menuId: menu.key.id,
      run: async (n) => {
        const v = list[n - 1];
        if (!v) return;
        await sock.sendMessage(jid, { text: '⏳ Downloading… please wait' });
        const w = media.workDir();
        try {
          await media.limited(async () => {
            const f = require('path').join(w.dir, 'video.mp4');
            await media.fetchToFile(v.url, f);
            await sock.sendMessage(jid, { video: { url: f }, mimetype: 'video/mp4', caption: `🎵 ${media.safeName(v.title, 'TikTok')}\n\n${s.footer}` });
          });
        } catch (e) {
          if (!(e instanceof UserError)) console.error('[tts] download', e.message);
          await sock.sendMessage(jid, { text: '❌ ' + (e instanceof UserError ? e.message : 'Download failed. Please try again later.') });
        } finally { w.cleanup(); }
      }
    });
  }
};
