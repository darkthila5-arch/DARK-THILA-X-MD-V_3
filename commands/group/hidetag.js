module.exports = {
  name: 'hidetag', desc: 'Hidden mention for everyone',
  group: true, admin: true, needMeta: true,
  async run({ sock, jid, text, meta }) {
    await sock.sendMessage(jid, { text: text || ' ', mentions: meta.participants.map((p) => p.id) });
  }
};
