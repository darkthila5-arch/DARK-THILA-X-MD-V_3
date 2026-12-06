module.exports = {
  name: 'leave', desc: 'Bot leaves this group',
  group: true, owner: true,
  async run({ sock, jid }) { await sock.groupLeave(jid); }
};
