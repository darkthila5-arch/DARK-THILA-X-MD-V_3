// YouTube audio / video for .song and .video
//   1) y2mate (converter site)   2) yt-dlp (kept up to date automatically)   3) the old ytdl-core as a last try
// YouTube answers "Sign in to confirm you're not a bot" to most datacenter IPs (Railway too). If that happens:
//   YTDLP_COOKIES_B64 = cookies.txt of a spare Google account (base64)   and / or   YTDLP_PROXY = a residential proxy
const fs = require('fs');
const path = require('path');
const yts = require('yt-search');
const media = require('./media');
const ytdlp = require('./ytdlp');
const y2mate = require('./y2mate');

const idOf = (u) => (String(u).match(/(?:v=|youtu\.be\/|shorts\/|embed\/)([\w-]{11})/) || [])[1];

// title / thumbnail / duration for a link that was pasted
async function details(v) {
  if (v.title) return v;
  const id = idOf(v.url);
  if (!id) return v;
  try { const r = await yts({ videoId: id }); return { ...v, title: r.title, thumb: r.thumbnail, duration: r.timestamp }; } catch { return v; }
}

async function fetchMedia(url, { audio }) {
  return media.limited(async () => {
    const w = media.workDir();
    const errs = [];
    try {
      // order can be changed with YT_PROVIDERS, e.g.  YT_PROVIDERS=ytdlp,y2mate   (default: y2mate,ytdlp,ytdl)
      const order = String(process.env.YT_PROVIDERS || 'y2mate,ytdlp,ytdl').split(',').map((x) => x.trim().toLowerCase());
      const providers = {
        y2mate: async () => ({ ...(await y2mate.download(url, { audio, dir: w.dir })) }),
        ytdlp: async () => {
          const r = await ytdlp.download(url, { site: 'youtube', audio, dir: w.dir });
          return { buf: fs.readFileSync(r.file), mime: r.mime, ext: path.extname(r.file) || (audio ? '.mp3' : '.mp4') };
        },
        ytdl: async () => {
          const { ytBuffer } = require('./helpers');
          const { buf } = await ytBuffer(url, audio ? { quality: 'highestaudio', filter: 'audioonly' } : { quality: '18' });
          return { buf, mime: audio ? 'audio/mp4' : 'video/mp4', ext: audio ? '.m4a' : '.mp4' };
        }
      };
      for (const name of order) {
        if (!providers[name]) continue;
        try { const r = await providers[name](); console.log(`[youtube] ${name} ok (${Math.round(r.buf.length / 1024)} KB)`); return r; }
        catch (e) { errs.push(`${name}: ${e.message}`); }
      }
      console.warn('[youtube] failed ->', errs.join(' | '));
      const blocked = errs.some((x) => /sign in|not a bot|confirm you/i.test(x));
      throw new media.UserError(blocked
        ? 'YouTube is blocking this server right now (bot check). Please try again later.'
        : 'Could not download this from YouTube. Try another link or try again later.');
    } finally { w.cleanup(); }
  });
}

module.exports = { fetchMedia, details };
