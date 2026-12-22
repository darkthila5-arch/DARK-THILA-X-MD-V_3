const a = require('../../lib/automod');
module.exports = {
  name: 'remind', desc: 'Reminder', usage: '.remind 10m drink water (m, h, d)',
  async run({ sock, jid, args, reply, prefix, senderKey }) {
    const t = /^(\d{1,4})([mhd])$/.exec(args[0] || ''), text = args.slice(1).join(' ').slice(0, 500);
    if (!t || !+t[1] || !text) return reply(`Usage: ${prefix}remind 10m drink water (m, h, d)`);
    a.addJob(sock.sessionId, { jid, by: senderKey, text, at: Date.now() + t[1] * { m: 6e4, h: 36e5, d: 864e5 }[t[2]] });
    return reply('✅ Reminder set.');
  }
};
