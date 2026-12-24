const premium = require('../../lib/premium');

module.exports = {
  name: 'plan',
  desc: 'Show your plan and premium commands',
  async run({ sock, reply, prefix }) {
    const p = premium.plan(sock.sessionId);
    const status = !p.active ? 'Free' : p.until ? `⭐ Premium until ${premium.when(p.until)}` : '⭐ Premium (lifetime)';
    const list = premium.cmds().map((n) => prefix + n).join(', ') || 'none';
    const contact = !p.active && process.env.PREMIUM_CONTACT ? `\n\nTo upgrade: ${process.env.PREMIUM_CONTACT}` : '';
    await reply(`*Your plan:* ${status}\n*Premium commands:* ${list}${contact}`);
  }
};
