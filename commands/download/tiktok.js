module.exports = {
  name: 'tiktok', aliases: ['tt'], desc: 'TikTok video without watermark',
  async run({ sock, jid, m, args, reply, s, prefix }) {
    const url = args[0];
    if (!url) return reply(`Usage: ${prefix}tiktok <link>`);
    await reply('⬇️ Downloading...');
    const j = await (await fetch('https://www.tikwm.com/api/?url=' + encodeURIComponent(url))).json();
    if (!j.data?.play) return reply('❌ Could not download that link.');
    await sock.sendMessage(jid, { video: { url: j.data.play }, caption: `🎵 ${j.data.title || ''}\n\n${s.footer}` }, { quoted: m });
  }
};
