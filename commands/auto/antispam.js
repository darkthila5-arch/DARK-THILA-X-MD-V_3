const a = require('../../lib/automod');
module.exports = {
  name: 'antispam', desc: 'Block message flooding', usage: '.antispam on / off', group: true, admin: true,
  async run({ sock, jid, args, reply, prefix }) {
    if (!['on', 'off'].includes(args[0])) return reply(`Usage: ${prefix}antispam on / off`);
    a.group(sock.sessionId, jid).antispam = args[0] === 'on'; a.save(sock.sessionId);
    return reply(`✅ Anti-spam ${args[0].toUpperCase()} (the bot must be admin)`);
  }
};
