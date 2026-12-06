const settings = require('../../lib/settings');
module.exports = {
  name: 'setbotname', desc: 'Change the bot name', owner: true,
  async run({ sock, text, reply, prefix }) {
    if (!text) return reply(`Usage: ${prefix}setbotname New Name`);
    settings.set(sock.sessionId, { botName: text });
    reply(`✅ Bot name changed to *${text}*`);
  }
};
