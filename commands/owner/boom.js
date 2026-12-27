// .boom <count>              (reply to a sticker / image / video) -> sends it that many times
// .boom <text> <count>       -> sends the text that many times
// Session owner only. Capped + paced, so the number does not get banned for spam.
const mediaset = require('../../lib/mediaset');

const MAX = 20;
const GAP = 1200; // ms between sends
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

module.exports = {
  name: 'boom', aliases: ['spam'],
  category: 'Owner',
  owner: true, noCooldown: true,
  desc: 'Send a message/sticker/image/video several times',
  usage: '.boom <count> (reply to sticker/image/video) | .boom <text> <count>',
  async run({ sock, m, jid, args, reply, prefix }) {
    if (!args.length) return reply(`Use: ${prefix}boom <count> (reply to a sticker/image/video), or ${prefix}boom <text> <count>`);

    const last = args[args.length - 1];
    const n = parseInt(last, 10);
    if (!Number.isInteger(n) || String(n) !== last.trim() || n < 1) return reply('⚠️ අන්තිමට count එක (number) දෙන්න. උදා: .boom 10');
    if (n > MAX) return reply(`⚠️ Max ${MAX} ක් විතරයි (ban වෙන්න පුළුවන් නිසා).`);

    let kind = null, found = null;
    for (const k of ['image', 'video']) { // mediaset only knows image/audio/video; sticker is handled below
      const f = mediaset.findMedia(m, jid, k);
      if (f && (k !== 'image' || f.type !== 'sticker')) { kind = k; found = f; break; } // image search also matches stickers; keep it separate
    }
    if (!kind) { // no media -> fall back to a sticker check done manually, since mediaset has no 'sticker' bucket
      const baileys = require('@whiskeysockets/baileys');
      const baileysC = baileys.normalizeMessageContent(m.message) || {};
      const ci = Object.values(baileysC).find((v) => v && v.contextInfo)?.contextInfo;
      const q = ci?.quotedMessage && baileys.normalizeMessageContent(ci.quotedMessage);
      if (q?.stickerMessage) { kind = 'sticker'; found = { msg: { key: { remoteJid: jid, id: ci.stanzaId, fromMe: false, participant: ci.participant }, message: ci.quotedMessage }, type: 'sticker', body: q.stickerMessage }; }
    }

    let buf;
    if (kind) {
      try { buf = await mediaset.download(sock, found); }
      catch (e) { console.warn('[boom]', e.message); return reply('❌ File එක download කරගන්න බැරි වුණා.'); }
    } else {
      const text = args.slice(0, -1).join(' ').trim();
      if (!text) return reply(`Use: ${prefix}boom <count> (reply to a sticker/image/video), or ${prefix}boom <text> <count>`);
      kind = 'text';
    }

    const text = kind === 'text' ? args.slice(0, -1).join(' ').trim() : null;
    const content = () => (kind === 'text' ? { text }
      : kind === 'sticker' ? { sticker: buf }
      : kind === 'image' ? { image: buf }
      : { video: buf, mimetype: 'video/mp4' });

    let sent = 0;
    for (let i = 0; i < n; i++) {
      try { await sock.sendMessage(jid, content(), i === 0 ? { quoted: m } : undefined); sent++; }
      catch (e) { console.warn('[boom] send failed:', e.message); break; }
      if (i < n - 1) await sleep(GAP);
    }
    if (sent < n) await reply(`⚠️ ${sent}/${n} විතරයි යැව්වේ.`);
  }
};
