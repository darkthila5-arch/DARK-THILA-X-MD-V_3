const afk = require('../../lib/afk');
module.exports = {
  name: 'afk', desc: 'Auto reply while you are away', usage: '.afk sleeping',
  owner: true,
  async run({ sock, text, reply, isSessionOwner }) {
    if (!isSessionOwner) return reply('⚠️ .afk works only from the linked number.');
    const reason = text.trim().slice(0, 200) || 'Busy';
    afk.set(sock.sessionId, reason);
    await reply(`💤 AFK is on.\n📝 Reason: ${reason}\n\n_Send any message to turn it off._`);
  }
};
