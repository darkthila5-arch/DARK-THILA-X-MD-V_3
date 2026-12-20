// .toimg  (reply to a sticker) -> picture (animated sticker -> video)
const mediaset = require('../../lib/mediaset');
const sticker = require('../../lib/sticker');
module.exports = {
  name: 'toimg', aliases: ['toimage', 'topng'], desc: 'Sticker to picture', usage: '.toimg',
  async run({ sock, m, jid, reply, s, prefix }) {
    const found = mediaset.findMedia(m, jid, 'image');
    if (!found || found.type !== 'sticker') return reply(`🖼️ Reply to a sticker with *${prefix}toimg*`);
    let r;
    try { r = await sticker.toImage(await mediaset.download(sock, found)); }
    catch (e) { console.warn('[toimg]', e.message); return reply('❌ ' + (e.name === 'UserError' || e.constructor?.name === 'UserError' ? e.message : "Couldn't convert that sticker.")); }
    if (r.kind === 'video') return sock.sendMessage(jid, { video: r.buf, mimetype: 'video/mp4', gifPlayback: true, caption: s.footer }, { quoted: m });
    return sock.sendMessage(jid, { image: r.buf, caption: s.footer }, { quoted: m });
  }
};
