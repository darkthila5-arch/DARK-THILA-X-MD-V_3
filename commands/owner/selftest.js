const { diagnose, selfJids } = require('../../lib/self');
const settings = require('../../lib/settings');

// Shows WHY messages to your own inbox might not arrive. Send  .selftest  and share the answer with the developer.
module.exports = {
  name: 'selftest', aliases: ['diag'], owner: true, desc: 'Test sending to your own inbox (shows errors)',
  async run({ sock, reply }) {
    let ver = '?'; try { ver = require('@whiskeysockets/baileys/package.json').version; } catch {}
    const s = settings.get(sock.sessionId);
    await reply('🧪 Testing… (up to 30 seconds)');
    const lines = await diagnose(sock);
    await reply(
      `🧪 *SELF TEST*\n\n` +
      `Baileys : ${ver}\nNode : ${process.version}\n` +
      `user.id : ${sock.user?.id}\nuser.lid: ${sock.user?.lid || '— none —'}\nown jids: ${selfJids(sock).join(', ')}\n\n` +
      `${lines.join('\n')}\n\n` +
      `antidelete: ${s.antidelete ? 'ON' : 'OFF'} (${s.antideleteDest}) · view-once: ${s.viewOnce ? 'ON' : 'OFF'}\n\n` +
      `✅ lines = a test message should now be in your inbox ("Message yourself").`
    );
  }
};
