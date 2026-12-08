// Sends the settings-page link + a NEW password to the linked number's own chat (never to a group)
const { selfJids, errText } = require('../../lib/self');
const num = (j) => String(j || '').split('@')[0].split(':')[0];

module.exports = {
  name: 'panel', aliases: ['settingspass'], desc: 'Get settings page link + new password (sent to your inbox)', owner: true,
  async run({ sock, jid, isGroup, reply }) {
    const bot = require('../../lib/bot'); // lazy: avoids circular require while commands load
    const r = await bot.issuePassword(sock.sessionId);
    if (r.sent) return reply('✅ Settings link + new password sent to your inbox (message yourself).');
    // could not reach the inbox: if this IS the owner's own chat (or any private chat) answer right here
    const ownChat = selfJids(sock).some((j) => num(j) === num(jid));
    if (ownChat || !isGroup) {
      const url = `${require('../../lib/url').base()}/settings?s=${sock.sessionId}`;
      await reply(`🔐 Settings page\n🌐 ${url}`);
      return reply(r.password);
    }
    return reply(`⚠️ Could not send to your inbox${r.error ? ' (' + r.error + ')' : ''}. Type *.panel* in your own chat (Message yourself) or in a private chat instead.`);
  }
};
