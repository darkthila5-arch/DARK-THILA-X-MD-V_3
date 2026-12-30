// .autodel : admin's block list (reply to a photo / video / sticker, or give words)
const baileys = require('@whiskeysockets/baileys');
const autodel = require('../../lib/autodel');

module.exports = {
  name: 'autodel',
  desc: 'Block list: .autodel (reply to media) / text <words> / list',
  owner: true,
  async run({ sock, m, args, reply, prefix }) {
    if (sock.sessionId !== 'main') return reply('⚠️ Only the admin bot can change this list.');
    const a = (args[0] || '').toLowerCase();
    if (a === 'text') { autodel.addText(args.slice(1).join(' ')); return reply('✅ Text added to the auto delete list.'); }
    if (a === 'list') {
      const d = autodel.list();
      return reply(`Blocked media: ${d.media.length}\nBlocked text: ${d.texts.join(', ') || 'none'}\nRemove items on the /sessions page.`);
    }
    const msg = baileys.normalizeMessageContent(m.message) || {};
    const quoted = Object.values(msg).find((v) => v?.contextInfo)?.contextInfo?.quotedMessage;
    if (a === 'check') return reply(quoted ? await autodel.check(sock, m.key.remoteJid, quoted) : `Reply to a message with ${prefix}autodel check`);
    if (quoted && await autodel.addMedia(quoted)) return reply('✅ Added. Sessions that send this will have it deleted.');
    await reply(`Reply to a photo, video or sticker with ${prefix}autodel\nor ${prefix}autodel text <words>`);
  }
};
