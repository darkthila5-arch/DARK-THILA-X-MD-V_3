module.exports = {
  name: 'setdesc', desc: 'Change group description',
  group: true, admin: true, botAdmin: true,
  async run({ sock, jid, text, reply, prefix }) {
    if (!text) return reply(`Usage: ${prefix}setdesc text`);
    await sock.groupUpdateDescription(jid, text);
    reply('✅ Description updated.');
  }
};
