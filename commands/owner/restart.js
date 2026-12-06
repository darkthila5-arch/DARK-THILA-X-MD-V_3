// Restarts ONLY this session (other users' bots keep running)
module.exports = {
  name: 'restart', desc: 'Restart your bot session', owner: true,
  async run({ sock, reply }) {
    const bot = require('../../lib/bot'); // lazy: avoids circular require while commands load
    await reply('🔄 Restarting your bot...');
    setTimeout(() => bot.restart(sock.sessionId).catch((e) => console.error('restart', e.message)), 800);
  }
};
