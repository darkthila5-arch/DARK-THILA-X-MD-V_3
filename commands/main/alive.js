const { fmtUptime } = require('../../lib/helpers');
const settings = require('../../lib/settings');
const aliveMedia = require('../../lib/aliveMedia');

const TZ = process.env.TIMEZONE || 'Asia/Colombo';

module.exports = {
  name: 'alive',
  desc: 'Check if the bot is online',
  async run({ sock, jid, m, s, prefix, commands }) {
    const time = new Date().toLocaleTimeString('en-US', { timeZone: TZ, hour: '2-digit', minute: '2-digit' });
    const caption =
      `*${s.botName}*\n\n` +
      `*✅ Bot is alive & running*\n` +
      `*🕕 Time : ${time}*\n` +
      `*⏱ Uptime   : ${fmtUptime(process.uptime())}*\n` +
      `*⚡ Prefix   : ${prefix}*\n` +
      `*📦 Commands : ${commands.length}*\n\n` +
      `*Type ${prefix}menu to see all commands*\n\n` +
      `> *${s.footer}*`;
    const img = settings.imageSource(s.botImage);
    // noStyle: the text is already formatted (auto-bold would break the "> " quote line)
    await sock.sendMessage(jid, { ...(img ? { ...img, caption } : { text: caption }), noStyle: true }, { quoted: m });

    // then the voice note, then the video note (both optional, uploaded on the Settings page)
    for (const [src, kind] of [[s.aliveAudio, 'audio'], [s.aliveVideo, 'video']]) {
      if (!src) continue;
      try {
        const buf = await aliveMedia.prepare(src, kind);
        await sock.sendMessage(jid, kind === 'audio'
          ? { audio: buf, mimetype: 'audio/ogg; codecs=opus', ptt: true, noChannel: true }
          : { video: buf, mimetype: 'video/mp4', ptv: true, noChannel: true });
      } catch (e) { console.error(`[alive] ${kind}:`, e.message); }
    }
  }
};
