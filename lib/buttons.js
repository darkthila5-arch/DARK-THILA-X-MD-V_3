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
// status card with the channel name (unless the channel label is switched off for this session)
const cardFor = (sock, quoted) => {
  const s = require('./settings').get(sock.sessionId);
  return s.channelLabel === false ? quoted : require('./catalog').quoteFor(sock, s);
};

async function sendList(sock, jid, { text, footer, buttonText, rows, section = 'Categories' }, quoted) {
  quoted = cardFor(sock, quoted);
  const contextInfo = await require('./channel').forwardInfo(sock).catch(() => ({})); // same "from channel" look as every other message
  const content = { listMessage: { title: '', description: bold(text), footerText: footer || '', buttonText, listType: 1,
    sections: [{ title: section, rows }], ...(contextInfo.forwardedNewsletterMessageInfo ? { contextInfo } : {}) } };
  const msg = baileys.generateWAMessageFromContent(jid, content, { userJid: sock.user.id, quoted });
  const nodes = [{ tag: 'biz', attrs: {}, content: [{ tag: 'list', attrs: { type: 'product_list', v: '2' } }] }];
  await sock.relayMessage(jid, msg.message, { messageId: msg.key.id, additionalNodes: nodes });
  return msg;
}

// ONE interactive message: bot image on top, menu text, buttons, "Forwarded from channel" look. Works in private chats and groups.
//   style 'quick' -> one button row per category (like most bot menus, also visible on WhatsApp Web)
//   style 'list'  -> a single "Open menu" button that opens a list
// Taps arrive as interactiveResponseMessage; tappedId() turns them back into the ".menu <category>" command.
async function sendMenuCard(sock, jid, { text, footer, buttonText = 'Open menu', rows, section = 'Categories', image, style = 'quick', product, extra }, quoted) {
  quoted = cardFor(sock, quoted);
  const channel = require('./channel');
  const { proto } = baileys;
  const IM = proto.Message.InteractiveMessage;
  let media = image && !product ? await baileys.prepareWAMessageMedia(image, { upload: sock.waUploadToServer }) : null;
  const contextInfo = typeof channel.forwardInfo === 'function' ? await channel.forwardInfo(sock).catch(() => ({})) : {}; // older channel.js has no forwardInfo
  if (product) { // catalog card as the header of the same message
    const { imageMessage } = await baileys.prepareWAMessageMedia({ image: product.product.productImage }, { upload: sock.waUploadToServer });
    media = { productMessage: { ...product, product: { ...product.product, productImage: imageMessage } } };
  }
  const buttons = style === 'list'
    ? [{ name: 'single_select', buttonParamsJson: JSON.stringify({ title: buttonText,
        sections: [{ title: section, rows: rows.map((r) => ({ title: r.title, description: r.description || '', id: r.rowId })) }] }) }]
    : rows.map((r) => r.url ? { name: 'cta_url', buttonParamsJson: JSON.stringify({ display_text: r.short, url: r.url, merchant_url: r.url }) } : ({ name: 'quick_reply', buttonParamsJson: JSON.stringify({ display_text: r.short || r.title, id: r.rowId }) }));
  if (extra) buttons.unshift({ name: 'quick_reply', buttonParamsJson: JSON.stringify({ display_text: extra.text, id: extra.id }) });
  const interactiveMessage = IM.create({
    header: media ? IM.Header.create({ ...media, hasMediaAttachment: true }) : IM.Header.create({ title: '', hasMediaAttachment: false }),
    body: IM.Body.create({ text }),
    footer: IM.Footer.create({ text: footer || '' }),
    nativeFlowMessage: IM.NativeFlowMessage.create({ buttons }),
    contextInfo
  });
  const content = { viewOnceMessage: { message: { messageContextInfo: { deviceListMetadata: {}, deviceListMetadataVersion: 2 }, interactiveMessage } } };
  const msg = baileys.generateWAMessageFromContent(jid, content, { userJid: sock.user.id, quoted });
  const nodes = [{ tag: 'biz', attrs: {}, content: [{ tag: 'interactive', attrs: { type: 'native_flow', v: '1' },
    content: [{ tag: 'native_flow', attrs: { v: '9', name: 'mixed' } }] }] }];
  await sock.relayMessage(jid, msg.message, { messageId: msg.key.id, additionalNodes: nodes });
  return msg;
}

module.exports = { tappedId, sendList, sendMenuCard, sendListImage: sendMenuCard };
