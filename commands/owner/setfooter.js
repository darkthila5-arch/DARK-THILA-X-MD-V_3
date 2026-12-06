const settings = require('../../lib/settings');
module.exports = {
  name: 'setfooter', desc: 'Change the footer text', owner: true,
  async run({ sock, text, reply, prefix }) {
    if (!text) return reply(`Usage: ${prefix}setfooter text`);
    settings.set(sock.sessionId, { footer: text });
    reply('✅ Footer updated.');
  }
};
