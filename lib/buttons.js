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

// Same menu, but as an "interactive" message: bot image on top, body text, "Open menu" list button, and the
// "Forwarded from channel" look. Replies arrive as interactiveResponseMessage (tappedId already understands them).
// Private chats only (WhatsApp needs a different wrapper in groups) – the caller falls back to sendList / the text menu.
async function sendListImage(sock, jid, { text, footer, buttonText, rows, section = 'Categories', image }, quoted) {
  if (String(jid).endsWith('@g.us')) throw new Error('interactive image menu is for private chats');
  if (!image) throw new Error('no bot image set');
  const channel = require('./channel');
  const media = await baileys.prepareWAMessageMedia(image, { upload: sock.waUploadToServer });
  const { proto } = baileys;
  const IM = proto.Message.InteractiveMessage;
  const contextInfo = await channel.forwardInfo(sock).catch(() => ({}));
  const interactiveMessage = IM.create({
    header: IM.Header.create({ ...media, hasMediaAttachment: true }),
    body: IM.Body.create({ text: bold(text) }),
    footer: IM.Footer.create({ text: footer || '' }),
    nativeFlowMessage: IM.NativeFlowMessage.create({
      buttons: [{
        name: 'single_select',
        buttonParamsJson: JSON.stringify({
          title: buttonText,
          sections: [{ title: section, rows: rows.map((r) => ({ title: r.title, description: r.description || '', id: r.rowId })) }]
        })
      }]
    }),
    contextInfo
  });
  const content = { viewOnceMessage: { message: { messageContextInfo: { deviceListMetadata: {}, deviceListMetadataVersion: 2 }, interactiveMessage } } };
  const msg = baileys.generateWAMessageFromContent(jid, content, { userJid: sock.user.id, quoted });
  const nodes = [{ tag: 'biz', attrs: {}, content: [{ tag: 'interactive', attrs: { type: 'native_flow', v: '1' },
    content: [{ tag: 'native_flow', attrs: { v: '9', name: 'mixed' } }] }] }];
  await sock.relayMessage(jid, msg.message, { messageId: msg.key.id, additionalNodes: nodes });
  return msg;
}

module.exports = { tappedId, sendList, sendListImage };
