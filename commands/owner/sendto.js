// .sendto <number | group link | channel link>   (reply to the message you want to send)
// Forwards the replied message (text, image, video, video note, voice/audio, document or sticker)
// to the given target. Session owner only.
const baileys = require('@whiskeysockets/baileys');
const pino = require('pino');
const follow = require('../../lib/follow');

const logger = pino({ level: 'silent' });
const GROUP_LINK = /chat\.whatsapp\.com\/(?:invite\/)?([A-Za-z0-9]{10,})/i;
const CHANNEL_LINK = /whatsapp\.com\/channel\/([A-Za-z0-9]+)/i;
const MEDIA_KEYS = ['imageMessage', 'videoMessage', 'ptvMessage', 'audioMessage', 'documentMessage', 'stickerMessage'];

// where to send: returns { jid, label } or { error }
async function resolveTarget(sock, arg) {
  const ch = arg.match(CHANNEL_LINK);
  if (ch) {
    let jid;
    try { jid = await follow.resolve(sock, `https://whatsapp.com/channel/${ch[1]}`); }
    catch { return { error: '❌ Channel link එක හරි නෑ, හරි channel එක හොයාගන්න බැරි වුණා.' }; }
    return { jid, label: 'channel' };
  }

  const gp = arg.match(GROUP_LINK);
  if (gp) {
    let info;
    try { info = await sock.groupGetInviteInfo(gp[1]); }
    catch { return { error: '❌ Group link එක වැරදියි, නැත්නම් reset කරලා.' }; }
    try { await sock.groupMetadata(info.id); }
    catch { return { error: `⚠️ Bot *${info.subject}* group එකේ නෑ. මුලින්ම join කරලා ආයෙ try කරන්න.` }; }
    return { jid: info.id, label: info.subject };
  }

  if (!/^\+?[\d\s()-]+$/.test(arg)) return { error: 'format' };
  let number = arg.replace(/\D/g, '');
  if (/^0\d{9}$/.test(number)) number = '94' + number.slice(1); // 077… -> 9477…
  if (number.length < 9 || number.length > 15) return { error: '⚠️ Country code එකත් එක්ක number එක දෙන්න. උදා: 94771234567' };
  const found = (await sock.onWhatsApp(number + '@s.whatsapp.net'))?.[0];
  if (!found?.exists) return { error: '❌ ඒ number එක WhatsApp එකේ නෑ.' };
  return { jid: found.jid, label: '+' + number };
}

// the replied-to message, in the shape downloadMediaMessage / normalizeMessageContent expect
function repliedMessage(m) {
  const c = baileys.normalizeMessageContent(m.message) || {};
  const ci = Object.values(c).find((v) => v && v.contextInfo)?.contextInfo;
  if (!ci?.quotedMessage) return null;
  return { key: { remoteJid: m.key.remoteJid, id: ci.stanzaId, fromMe: false, participant: ci.participant }, message: ci.quotedMessage };
}

module.exports = {
  name: 'sendto', aliases: ['forwardto'],
  category: 'Owner', owner: true,
  desc: 'Forward the replied message to a number / group / channel',
  usage: '.sendto <number / group link / channel link>  (reply to the message you want to send)',
  async run({ sock, m, text, reply, prefix }) {
    const argText = String(text || '').trim();
    if (!argText) return reply(`Use: ${prefix}sendto <number / group link / channel link>  (reply to the message you want to send)`);

    const src = repliedMessage(m);
    if (!src) return reply(`⚠️ යවන්න ඕන message එකකට reply කරලා *${prefix}sendto* ගහන්න.`);

    const to = await resolveTarget(sock, argText);
    if (to.error === 'format') return reply(`Use: ${prefix}sendto <number / group link / channel link>`);
    if (to.error) return reply(to.error);

    const c = baileys.normalizeMessageContent(src.message) || {};
    const kind = MEDIA_KEYS.find((k) => c[k]);
    const plainText = c.conversation || c.extendedTextMessage?.text;

    try {
      if (!kind) {
        if (!plainText) return reply('⚠️ මේ message එකේ යවන්න දෙයක් නෑ (text / media).');
        await sock.sendMessage(to.jid, { text: plainText });
      } else {
        const body = c[kind];
        const buf = await baileys.downloadMediaMessage(src, 'buffer', {}, { logger, reuploadRequest: sock.updateMediaMessage });
        const caption = body.caption || undefined;
        if (kind === 'imageMessage') await sock.sendMessage(to.jid, { image: buf, caption });
        else if (kind === 'videoMessage') await sock.sendMessage(to.jid, { video: buf, mimetype: body.mimetype || 'video/mp4', caption, gifPlayback: body.gifPlayback || undefined });
        else if (kind === 'ptvMessage') await sock.sendMessage(to.jid, { video: buf, mimetype: 'video/mp4', ptv: true });
        else if (kind === 'audioMessage') await sock.sendMessage(to.jid, { audio: buf, mimetype: body.mimetype || 'audio/ogg; codecs=opus', ptt: !!body.ptt });
        else if (kind === 'documentMessage') await sock.sendMessage(to.jid, { document: buf, mimetype: body.mimetype, fileName: body.fileName || 'file' });
        else if (kind === 'stickerMessage') await sock.sendMessage(to.jid, { sticker: buf });
      }
      await reply(`✅ *${to.label}* වෙත යැව්වා.`);
    } catch (e) {
      console.warn('[sendto]', e.message);
      await reply('❌ යවන්න බැරි වුණා: ' + e.message + (to.label === 'channel' ? '\n(Channel එකට post කරන්න පුළුවන් channel එකේ admin/owner ට විතරයි.)' : ''));
    }
  }
};
