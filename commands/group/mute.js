module.exports = {
  name: 'mute', aliases: ['close'], desc: 'Only admins can send messages',
  group: true, admin: true, botAdmin: true,
  async run({ sock, jid, reply }) {
    await sock.groupSettingUpdate(jid, 'announcement');
    reply('🔇 Group closed. Only admins can send.');
  }
};
