// WhatsApp list buttons. Unofficial: some WhatsApp versions may not show them.
const baileys = require('@whiskeysockets/baileys');
const { bold } = require('./style');

// tapped button / list row -> the id we gave it ('' when the message is not a tap)
function tappedId(c) {
  const p = c.interactiveResponseMessage?.nativeFlowResponseMessage?.paramsJson;
  if (p) { try { return JSON.parse(p).id || ''; } catch { return ''; } }
  return c.listResponseMessage?.singleSelectReply?.selectedRowId
    || c.templateButtonReplyMessage?.selectedId || c.buttonsResponseMessage?.selectedButtonId || '';
}

// "list message" format (no image header); replies arrive as listResponseMessage
async function sendList(sock, jid, { text, footer, buttonText, rows, section = 'Categories' }, quoted) {
  const content = { listMessage: { title: '', description: bold(text), footerText: footer || '', buttonText, listType: 1,
    sections: [{ title: section, rows }] } };
  const msg = baileys.generateWAMessageFromContent(jid, content, { userJid: sock.user.id, quoted });
  const nodes = [{ tag: 'biz', attrs: {}, content: [{ tag: 'list', attrs: { type: 'product_list', v: '2' } }] }];
  await sock.relayMessage(jid, msg.message, { messageId: msg.key.id, additionalNodes: nodes });
  return msg;
}

module.exports = { tappedId, sendList };
