// .fulldp (reply to a photo): own profile picture, uncropped. .fulldp group: this group's picture.
const baileys = require('@whiskeysockets/baileys');

module.exports = {
  name: 'fulldp',
  desc: 'Full size DP, no crop (.fulldp / .fulldp group)',
  owner: true,
  async run({ sock, m, jid, args, reply, prefix }) {
    const group = (args[0] || '').toLowerCase() === 'group';
    if (group && !jid.endsWith('@g.us')) return reply(`Use ${prefix}fulldp group inside a group.`);
    const msg = baileys.normalizeMessageContent(m.message) || {};
    const quoted = baileys.normalizeMessageContent(Object.values(msg).find((v) => v?.contextInfo)?.contextInfo?.quotedMessage) || {};
    const image = msg.imageMessage || quoted.imageMessage;
    if (!image) return reply(`🖼️ Reply to a photo with ${prefix}fulldp`);
    if (Number(image.fileLength || 0) > 10e6) return reply('That photo is too big (max 10 MB).');
    const chunks = [];
    for await (const c of await baileys.downloadContentFromMessage(image, 'image')) chunks.push(c);
    const img = await require('sharp')(Buffer.concat(chunks)).rotate()
      .resize(720, 720, { fit: 'inside' }).flatten({ background: '#000000' }).jpeg({ quality: 85 }).toBuffer();
    try {
      await sock.query({
      tag: 'iq',
      attrs: { to: baileys.S_WHATSAPP_NET, type: 'set', xmlns: 'w:profile:picture', ...(group ? { target: jid } : {}) },
      content: [{ tag: 'picture', attrs: { type: 'image' }, content: img }]
    });
    } catch (e) {
      if (group) return reply('❌ Could not change the group picture. Make me a group admin first.');
      throw e;
    }
    await reply(group ? '✅ Group picture updated.' : '✅ Full DP updated.');
  }
};
