const { normalizeMessageContent } = require('@whiskeysockets/baileys');
const ytdl = require('@distube/ytdl-core');
const yts = require('yt-search');
const settings = require('./settings');
const { tappedId } = require('./buttons');

const num = (j) => String(j || '').split('@')[0].split(':')[0];

const fmtUptime = (s) => {
  const d = Math.floor(s / 86400), h = Math.floor((s % 86400) / 3600), m = Math.floor((s % 3600) / 60);
  return `${d}d ${h}h ${m}m ${Math.floor(s % 60)}s`;
};

function getText(m) {
  const c = normalizeMessageContent(m.message) || {};
  return tappedId(c) || c.conversation || c.extendedTextMessage?.text || c.imageMessage?.caption || c.videoMessage?.caption || '';
}

// id of the message that was replied to (quoted)
function getQuotedId(m) {
  const c = normalizeMessageContent(m.message) || {};
  return Object.values(c).find((v) => v && v.contextInfo)?.contextInfo?.stanzaId || null;
}

// mentioned users / replied user / numbers typed in args
function targets(m, args) {
  const c = normalizeMessageContent(m.message) || {};
  const ci = Object.values(c).find((v) => v && v.contextInfo)?.contextInfo || {};
  let list = [...(ci.mentionedJid || [])];
  if (!list.length && ci.participant) list = [ci.participant];
  if (!list.length)
    list = args.map((a) => a.replace(/\D/g, '')).filter((a) => a.length > 6).map((a) => a + '@s.whatsapp.net');
  return list;
}

// send text with the bot image on top (if set)
async function sendCard(sock, jid, m, caption, imageKey = 'botImage') {
  const img = settings.imageFor(settings.get(sock.sessionId), imageKey);
  return sock.sendMessage(jid, img ? { ...img, caption } : { text: caption }, { quoted: m });
}

async function ytBuffer(url, opts) {
  const info = await ytdl.getInfo(url);
  const format = ytdl.chooseFormat(info.formats, opts);
  if (Number(format.contentLength || 0) > 60 * 1024 * 1024) throw new Error('File too large (60MB+)');
  const chunks = [];
  for await (const ch of ytdl.downloadFromInfo(info, { format })) chunks.push(ch);
  return { buf: Buffer.concat(chunks), title: info.videoDetails.title };
}

async function ytResolve(q) {
  if (ytdl.validateURL(q)) return { url: q };
  const r = await yts(q);
  const v = r.videos[0];
  if (!v) throw new Error('No results found');
  return { url: v.url, title: v.title, thumb: v.thumbnail, duration: v.timestamp };
}

module.exports = { num, fmtUptime, getText, getQuotedId, targets, sendCard, ytBuffer, ytResolve };
