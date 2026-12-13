// WhatsApp "native flow" buttons (list menu + quick replies). Unofficial: some WhatsApp versions may not show them.
const baileys = require('@whiskeysockets/baileys');

// tapped button / list row -> the id we gave it ('' when the message is not a tap)
function tappedId(c) {
  const p = c.interactiveResponseMessage?.nativeFlowResponseMessage?.paramsJson;
  if (p) { try { return JSON.parse(p).id || ''; } catch { return ''; } }
  return c.listResponseMessage?.singleSelectReply?.selectedRowId
    || c.templateButtonReplyMessage?.selectedId || c.buttonsResponseMessage?.selectedButtonId || '';
}

const list = (title, rows) => ({ name: 'single_select', buttonParamsJson: JSON.stringify({ title, sections: [{ title: 'Categories', rows }] }) });
const quick = (display_text, id) => ({ name: 'quick_reply', buttonParamsJson: JSON.stringify({ display_text, id }) });

async function send(sock, jid, { text, footer, image, buttons }, quoted) {
  let header = { hasMediaAttachment: false };
  if (image) {
    try { header = { hasMediaAttachment: true, ...(await baileys.prepareWAMessageMedia(image, { upload: sock.waUploadToServer })) }; }
    catch (e) { console.warn('[buttons] image skipped:', e.message); }
  }
  // no viewOnceMessage wrapper: some WhatsApp clients drop the buttons when it is wrapped
  const content = {
    messageContextInfo: { deviceListMetadata: {}, deviceListMetadataVersion: 2 },
    interactiveMessage: { header, body: { text }, footer: { text: footer || '' }, nativeFlowMessage: { buttons } }
  };
  const msg = baileys.generateWAMessageFromContent(jid, content, { userJid: sock.user.id, quoted });
  const nodes = [{ tag: 'biz', attrs: {}, content: [{ tag: 'interactive', attrs: { type: 'native_flow', v: '1' }, content: [{ tag: 'native_flow', attrs: { v: '9', name: 'mixed' } }] }] }];
  if (!jid.endsWith('@g.us')) nodes.push({ tag: 'bot', attrs: { biz_bot: '1' } });
  await sock.relayMessage(jid, msg.message, { messageId: msg.key.id, additionalNodes: nodes });
  return msg;
}

// older "list message" format (no image header); replies arrive as listResponseMessage
async function sendList(sock, jid, { text, footer, buttonText, rows }, quoted) {
  const content = { listMessage: { title: '', description: text, footerText: footer || '', buttonText, listType: 1,
    sections: [{ title: 'Categories', rows }] } };
  const msg = baileys.generateWAMessageFromContent(jid, content, { userJid: sock.user.id, quoted });
  const nodes = [{ tag: 'biz', attrs: {}, content: [{ tag: 'list', attrs: { type: 'product_list', v: '2' } }] }];
  await sock.relayMessage(jid, msg.message, { messageId: msg.key.id, additionalNodes: nodes });
  return msg;
}

module.exports = { tappedId, list, quick, send, sendList };
