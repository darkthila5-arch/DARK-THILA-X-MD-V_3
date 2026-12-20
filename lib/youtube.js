// YouTube audio / video for .song and .video
//   1) yt-dlp (kept up to date automatically, same tool that already serves Facebook / TikTok / Instagram)
//   2) the old ytdl-core as a last try
// YouTube answers "Sign in to confirm you're not a bot" to most datacenter IPs (Railway too). If that happens:
//   YTDLP_COOKIES_B64 = cookies.txt of a spare Google account (base64)   and / or   YTDLP_PROXY = a residential proxy
const fs = require('fs');
const path = require('path');
const yts = require('yt-search');
const media = require('./media');
const ytdlp = require('./ytdlp');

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
      try {
        const r = await ytdlp.download(url, { site: 'youtube', audio, dir: w.dir });
        return { buf: fs.readFileSync(r.file), mime: r.mime, ext: path.extname(r.file) || (audio ? '.mp3' : '.mp4') };
      } catch (e) { errs.push('yt-dlp: ' + e.message); }
      try {
        const { ytBuffer } = require('./helpers');
        const { buf } = await ytBuffer(url, audio ? { quality: 'highestaudio', filter: 'audioonly' } : { quality: '18' });
        return { buf, mime: audio ? 'audio/mp4' : 'video/mp4', ext: audio ? '.m4a' : '.mp4' };
      } catch (e) { errs.push('ytdl-core: ' + e.message); }
      console.warn('[youtube] failed ->', errs.join(' | '));
      const blocked = errs.some((x) => /sign in|not a bot|confirm you/i.test(x));
      throw new media.UserError(blocked
        ? 'YouTube is blocking this server right now (bot check). Please try again later.'
        : 'Could not download this from YouTube. Try another link or try again later.');
    } finally { w.cleanup(); }
  });
}

module.exports = { fetchMedia, details };
