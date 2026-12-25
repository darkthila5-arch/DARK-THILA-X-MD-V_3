// .fulldp (reply to a photo): sets this account's own profile picture without cropping it to a square
const baileys = require('@whiskeysockets/baileys');

module.exports = {
  name: 'fulldp',
  desc: 'Full size profile picture, no crop (reply to a photo)',
  owner: true,
  async run({ sock, m, reply, prefix }) {
    const msg = baileys.normalizeMessageContent(m.message) || {};
    const quoted = baileys.normalizeMessageContent(Object.values(msg).find((v) => v?.contextInfo)?.contextInfo?.quotedMessage) || {};
    const image = msg.imageMessage || quoted.imageMessage;
    if (!image) return reply(`🖼️ Reply to a photo with ${prefix}fulldp`);
    if (Number(image.fileLength || 0) > 10e6) return reply('That photo is too big (max 10 MB).');
    const chunks = [];
    for await (const c of await baileys.downloadContentFromMessage(image, 'image')) chunks.push(c);
    const img = await require('sharp')(Buffer.concat(chunks)).rotate()
      .resize(720, 720, { fit: 'inside' }).flatten({ background: '#000000' }).jpeg({ quality: 85 }).toBuffer();
    await sock.query({
      tag: 'iq',
      attrs: { to: baileys.S_WHATSAPP_NET, type: 'set', xmlns: 'w:profile:picture' },
      content: [{ tag: 'picture', attrs: { type: 'image' }, content: img }]
    });
    await reply('✅ Full DP updated.');
  }
};
