module.exports = {
  name: 'unmute', aliases: ['open'], desc: 'Everyone can send messages',
  group: true, admin: true, botAdmin: true,
  async run({ sock, jid, reply }) {
    await sock.groupSettingUpdate(jid, 'not_announcement');
    reply('🔊 Group opened. Everyone can send.');
  }
};
