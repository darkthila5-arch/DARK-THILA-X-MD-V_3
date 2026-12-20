// .video <name or link>  ->  card with the video  ->  reply 1 = video, 2 = document
const { ytResolve } = require('../../lib/helpers');
const youtube = require('../../lib/youtube');
const media = require('../../lib/media');
const pending = require('../../lib/pending');
const buttons = require('../../lib/buttons');
const { UserError, safeName } = media;

module.exports = {
  name: 'video', aliases: ['ytmp4'], desc: 'YouTube video (video / document)', usage: '.video <name or link>',
  async run({ sock, jid, m, text, reply, s, prefix, senderKey }) {
    if (!text) return reply(`Usage: ${prefix}video <name or link>`);
    await reply('🔎 Searching...');
    const v = await youtube.details(await ytResolve(text));
    const title = safeName(v.title, 'video');

    const caption = ['🎬 *Video Downloader*', '━━━━━━━━━━━━━━━━━━',
      `🎞️ *Title* : ${title}`, v.duration ? `⏱ *Duration* : ${v.duration}` : null, `🔗 *Link* : ${v.url}`, '━━━━━━━━━━━━━━━━━━',
      '*Reply to this message with a number:*', '', '1️⃣  🎬 Video', '2️⃣  📁 Document', '', `_${s.footer}_`]
      .filter((x) => x !== null).join('\n');

    let menu;
    try { menu = v.thumb ? await sock.sendMessage(jid, { image: { url: v.thumb }, caption }, { quoted: m }) : null; } catch (e) { console.warn('[video] card image failed:', e.message); }
    if (!menu) menu = await sock.sendMessage(jid, { text: caption }, { quoted: m });

    let tapMenu; // tappable buttons under the card (typing 1 / 2 still works)
    if (s.buttons) {
      try {
        tapMenu = await buttons.sendList(sock, jid, { text: 'Choose a format', footer: s.footer, buttonText: 'Download', section: 'Format',
          rows: [{ title: '🎬 Video', rowId: '1' }, { title: '📁 Document', rowId: '2' }] }, m);
      } catch (e) { console.warn('[video] buttons failed:', e.message); }
    }

    pending.set(sock, jid, senderKey, {
      menuId: menu.key.id,
      buttonId: tapMenu?.key.id,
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
