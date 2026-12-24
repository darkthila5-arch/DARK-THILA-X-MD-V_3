// The linked number's owner decides whether this number follows the channels.
const follow = require('../../lib/follow');

module.exports = {
  name: 'channels', desc: 'Our channels: see, follow, or stop auto follow', usage: '.channels | follow | stop', owner: true,
  async run({ sock, args, reply, prefix, isSessionOwner }) {
    if (!isSessionOwner) return reply('⚠️ Only the linked number itself can use this.');
    const links = follow.list();
    const op = (args[0] || '').toLowerCase();
    const bot = require('../../lib/bot'); // lazy: avoids circular require while commands load
    if (op === 'follow') {
      bot.setFollowConsent(sock.sessionId, true);
      return reply('✅ This number will follow our channels, including new ones added later, and may react to their posts. Stop with ' + prefix + 'channels stop');
    }
    if (op === 'stop') {
      bot.setFollowConsent(sock.sessionId, false);
      return reply('✅ No more channel follows. To leave a channel you already follow, unfollow it in WhatsApp.');
    }
    return reply(links.length
      ? `📢 *Our channels*\n\n${links.join('\n')}\n\n${prefix}channels follow – follow with this number\n${prefix}channels stop – stop auto follow`
      : 'No channels yet.');
  }
};
