module.exports = {
  name: 'setname', desc: 'Change group name',
  group: true, admin: true, botAdmin: true,
  async run({ sock, jid, text, reply, prefix }) {
    if (!text) return reply(`Usage: ${prefix}setname New Name`);
    await sock.groupUpdateSubject(jid, text);
    reply('✅ Group name updated.');
  }
};
