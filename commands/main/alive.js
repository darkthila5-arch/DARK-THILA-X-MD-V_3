const { fmtUptime } = require('../../lib/helpers');
const settings = require('../../lib/settings');
const aliveMedia = require('../../lib/aliveMedia');
const buttons = require('../../lib/buttons');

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
      (s.buttons ? `*Tap a button below* 👇\n\n` : `*Type ${prefix}menu to see all commands*\n*Type ${prefix}ping to check the speed*\n\n`) +
      `> *${s.footer}*`;
    const img = settings.imageFor(s, 'aliveImage');
    // buttons ON: image + text + Menu / Ping buttons. A tap arrives as the command itself.
    let sent = false;
    const catalog = require('../../lib/catalog');
    const product = catalog.productFor(sock, s, 'aliveImage');
    const quoted = product ? catalog.quoteFor(sock, s) : m;
    if (s.buttons) {
      const rows = [
        { title: '📜 Menu', short: '📜 Menu', rowId: `${prefix}menu` },
        { title: '⚡ Ping', short: '⚡ Ping', rowId: `${prefix}ping` }
      ];
      // same "Menu style" as .menu (Settings page): 'select' = list button, otherwise separate buttons. The other one is the fallback.
      for (const style of s.menuStyle === 'select' ? ['list', 'quick'] : ['quick', 'list']) {
        try { await buttons.sendMenuCard(sock, jid, { text: caption, footer: s.footer, rows, image: img, style, buttonText: 'Open', section: 'Options', product }, quoted); sent = true; break; }
        catch (e) { console.warn(`[alive] ${style} buttons failed:`, e.message); }
      }
    }
    if (!sent && product) {
      try { await sock.sendMessage(jid, { ...product, body: caption, footer: s.footer, noStyle: true }, { quoted }); sent = true; }
      catch (e) { console.warn('[alive] catalog card failed:', e.message); }
    }
    // noStyle: the text is already formatted (auto-bold would break the "> " quote line)
    if (!sent) await sock.sendMessage(jid, { ...(img ? { ...img, caption } : { text: caption }), noStyle: true }, { quoted: m });

    // then the voice note, then the video note (optional, from the Settings page), both in the channel-forward style
    for (const [src, kind] of [[s.aliveAudio, 'audio'], [s.aliveVideo, 'video']]) {
      if (!src) continue;
      try {
        const buf = await aliveMedia.prepare(src, kind);
        await sock.sendMessage(jid, kind === 'audio'
          ? { audio: buf, mimetype: 'audio/ogg; codecs=opus', ptt: true }
          : { video: buf, mimetype: 'video/mp4', ptv: true });
      } catch (e) { console.error(`[alive] ${kind}:`, e.message); }
    }
  }
};
