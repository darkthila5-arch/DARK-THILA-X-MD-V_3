// .send  → වෙන කෙනෙක්ගේ status එකකට reply කරලා ගහන්න
//   1) ඒ status එක ඔයාගේ inbox එකට එනවා
//   2) ඔයා ගහපු ".send" message එක Settings වල message එකට edit වෙනවා
const pino = require('pino');
const baileys = require('@whiskeysockets/baileys');
const settings = require('../../lib/settings');
const { sendInbox } = require('../../lib/self');
const statusStore = require('../../lib/statusStore');

const logger = pino({ level: 'silent' });
const MAX = 60 * 1024 * 1024;

module.exports = {
  name: 'send', aliases: ['getstatus'],
  desc: 'Reply to a status with .send to get it in your inbox', owner: true,
  async run({ sock, jid, m, reply, isSessionOwner, prefix }) {
    const cfg = settings.get(sock.sessionId);
    if (!isSessionOwner) return reply('⚠️ .send works only from the linked number.'); // only our own message can be edited
    if (!cfg.statusSend) return reply('⚠️ .send is turned off in Settings.');

    const c = baileys.normalizeMessageContent(m.message) || {};
    const ci = Object.values(c).find((v) => v && v.contextInfo)?.contextInfo;
    if (!ci?.quotedMessage || ci.remoteJid !== 'status@broadcast') return reply(`Reply to a status with ${prefix}send`);

    const q = baileys.normalizeMessageContent(ci.quotedMessage) || {};
    const kind = ['imageMessage', 'videoMessage', 'audioMessage'].find((k) => q[k]);
    const text = q.conversation || q.extendedTextMessage?.text || '';
    if (!kind && !text) return reply('⚠️ This status type cannot be sent.');
    if (kind && (q[kind].viewOnce || Number(q[kind].fileLength || 0) > MAX)) return reply('⚠️ This status cannot be sent.');

    const send = (content) => sendInbox(sock, { ...content, noChannel: true });
    const caption = kind ? q[kind].caption || '' : text;
    // our ".send" becomes the message saved in Settings (only after the status reached the inbox)
    const editMine = async () => {
      const note = String(cfg.sendMsg || '').trim();
      if (note) await sock.sendMessage(jid, { text: note, edit: m.key, noChannel: true });
    };

    if (!kind) { await send({ text: caption }); return editMine(); }

    // prefer the original status (it has the download link); the copy inside the reply usually does not
    const saved = statusStore.get(sock.sessionId, ci.stanzaId);
    const source = saved || { key: { remoteJid: 'status@broadcast', id: ci.stanzaId, participant: ci.participant, fromMe: false }, message: ci.quotedMessage };
    const media = baileys.normalizeMessageContent(source.message)?.[kind];
    if (!media?.url && !media?.directPath)
      return reply('⚠️ මේ status එක bot එක ළඟ නැහැ (bot එක restart වෙන්න කලින් හෝ offline වෙලා ඉද්දි දාපු එකක්). අලුත් status එකකින් බලන්න.');
    const buf = await baileys.downloadMediaMessage(source, 'buffer', {}, { logger, reuploadRequest: sock.updateMediaMessage });

    if (kind === 'imageMessage') await send({ image: buf, caption });
    else if (kind === 'videoMessage') await send({ video: buf, caption });
    else {
      await send({ audio: buf, mimetype: q[kind].mimetype || 'audio/ogg; codecs=opus', ptt: !!q[kind].ptt });
      if (caption) await send({ text: caption });
    }
    await editMine();
  }
};
