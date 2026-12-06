const { num } = require('../../lib/helpers');
module.exports = {
  name: 'tagall', desc: 'Mention everyone in the group',
  group: true, admin: true, needMeta: true,
  async run({ sock, jid, m, text, meta }) {
    const ids = meta.participants.map((p) => p.id);
    const body = `📢 *${text || 'Attention everyone!'}*\n\n` + ids.map((i) => `• @${num(i)}`).join('\n');
    await sock.sendMessage(jid, { text: body, mentions: ids }, { quoted: m });
  }
};
