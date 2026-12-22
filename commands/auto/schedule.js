const a = require('../../lib/automod');
module.exports = {
  name: 'schedule', desc: 'Send a message later (Sri Lanka time)', usage: '.schedule 18:30 Good evening', owner: true,
  async run({ sock, jid, args, reply, prefix, senderKey }) {
    const t = /^([01]?\d|2[0-3]):([0-5]\d)$/.exec(args[0] || ''), text = args.slice(1).join(' ').slice(0, 500);
    if (!t || !text) return reply(`Usage: ${prefix}schedule 18:30 Good evening`);
    const off = 5.5 * 36e5, now = Date.now();
    let at = Math.floor((now + off) / 864e5) * 864e5 + t[1] * 36e5 + t[2] * 6e4 - off;
    if (at <= now) at += 864e5;
    a.addJob(sock.sessionId, { jid, by: senderKey, text, at });
    return reply(`✅ Will be sent at ${args[0]} to this chat.`);
  }
};
