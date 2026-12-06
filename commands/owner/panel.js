// Sends the settings-page link + a NEW password to the linked number's own chat (never to a group)
module.exports = {
  name: 'panel', aliases: ['settingspass'], desc: 'Get settings page link + new password (sent to your inbox)', owner: true,
  async run({ sock, reply }) {
    const bot = require('../../lib/bot'); // lazy: avoids circular require while commands load
    const r = await bot.issuePassword(sock.sessionId);
    await reply(r.sent ? '✅ Settings link + new password sent to the bot number\'s inbox (message yourself).' : '⚠️ Could not send the message, try again.');
  }
};
