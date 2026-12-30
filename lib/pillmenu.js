// Two side-by-side buttons under the menu (the older "buttons message" format; not every WhatsApp draws it)
const baileys = require('@whiskeysockets/baileys');
const settings = require('./settings');
const { fmtUptime } = require('./helpers');

async function send(sock, { jid, m, s, commands, prefix }) {
  const cats = new Set(commands.map((c) => c.category)).size;
  const text = [
    `👋 Hello, ${m.pushName || 'Friend'}!`, `🌿 ${s.botName} — your WhatsApp assistant ✨`, '',
    '『 🤖 INFO BOT 』', `• Name: ${s.botName}`, `• Owner: ${s.ownerName || 'Owner'}`, `• Mode: ${s.botMode}`,
    `• Prefix: [ ${prefix} ]`, `• Runtime: ${fmtUptime(process.uptime())}`, `• Commands: ${commands.length} • ${cats} categories`, '',
    '👇 Tap a button below to open the menu.'
  ].join('\n');
  const button = (buttonId, displayText) => ({ buttonId, buttonText: { displayText }, type: 1 });
  const image = settings.imageFor(s, 'menuImage')?.image;
  const media = image ? await baileys.prepareWAMessageMedia({ image }, { upload: sock.waUploadToServer }) : null;
  const msg = baileys.generateWAMessageFromContent(jid, baileys.proto.Message.fromObject({ buttonsMessage: {
    contentText: text, footerText: s.footer, headerType: media ? 4 : 1, ...(media || {}),
    buttons: [button(`${prefix}menu list`, '☰ Menu'), button(`${prefix}status`, 'Status')]
  } }), { userJid: sock.user.id, quoted: m });
  const nodes = [{ tag: 'biz', attrs: {}, content: [{ tag: 'interactive', attrs: { type: 'native_flow', v: '1' },
    content: [{ tag: 'native_flow', attrs: { v: '9', name: 'mixed' } }] }] }];
  await sock.relayMessage(jid, msg.message, { messageId: msg.key.id, additionalNodes: nodes });
}
module.exports = { send };
