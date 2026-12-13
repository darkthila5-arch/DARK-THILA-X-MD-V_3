module.exports = {
  name: 'link', aliases: ['gclink'], desc: 'Get group invite link',
  group: true, admin: true, botAdmin: true,
  async run({ sock, jid, reply }) {
    reply('🔗 https://chat.whatsapp.com/' + (await sock.groupInviteCode(jid)));
  }
};
