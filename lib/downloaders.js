// One resolver per site.  resolve(url) -> { title, author, duration, getVideo(dir), getAudio(dir) }
// getVideo / getAudio write a file into `dir` and return { file, mime }.
// Fallback chains (public servers are often blocked, so each site tries more than one way):
//   TikTok    : tikwm.com API  ->  yt-dlp
//   Facebook  : yt-dlp         ->  page scrape (hd/sd links)
//   Instagram : yt-dlp (+ optional cookies)
const path = require('path');
const media = require('./media');
const ytdlp = require('./ytdlp');
const { UserError } = media;

async function audioFromVideo(getVideo, dir) {
  const v = await getVideo(dir);
  try { return { file: await media.toMp3(v.file, dir), mime: 'audio/mpeg' }; }
  catch (e) {
    if (e.code === 'NO_FFMPEG') return { file: v.file, mime: 'audio/mp4' }; // no ffmpeg: send the video's audio track as-is
    throw e;
  }
}

function ytdlpSource(url, site, info) {
  return {
    title: info.title, author: info.uploader, duration: info.duration, thumb: info.thumb,
    getVideo: (dir) => ytdlp.download(url, { site, dir }),
    getAudio: (dir) => ytdlp.download(url, { site, audio: true, dir })
  };
}

// ───── TikTok ─────
async function tiktok(url) {
  try {
    const r = await fetch('https://www.tikwm.com/api/?hd=1&url=' + encodeURIComponent(url),
      { headers: { 'user-agent': media.UA }, signal: AbortSignal.timeout(20000) });
    const j = await r.json();
    const d = j.data;
    if (j.code !== 0 || !d) throw new Error(j.msg || 'not found');
    const abs = (u) => (!u ? null : u.startsWith('http') ? u : 'https://www.tikwm.com' + u);
    const vurl = abs(d.hdplay) || abs(d.play);
    const murl = abs(d.music);
    const slideshow = Array.isArray(d.images) && d.images.length > 0;
    if (!vurl && !murl) throw new Error('no media in response');
    const getVideo = async (dir) => {
      if (slideshow || !vurl) throw new UserError('This TikTok is a photo slideshow (no video). Try the audio option.');
      const f = path.join(dir, 'video.mp4');
      await media.fetchToFile(vurl, f);
      return { file: f, mime: 'video/mp4' };
    };
    return {
      title: d.title, author: d.author?.nickname || d.author?.unique_id, duration: d.duration,
      thumb: abs(d.cover) || abs(d.origin_cover),
      getVideo,
      getAudio: async (dir) => {
        if (murl) { const f = path.join(dir, 'audio.mp3'); await media.fetchToFile(murl, f); return { file: f, mime: 'audio/mpeg' }; }
        return audioFromVideo(getVideo, dir);
      }
    };
  } catch (e) { console.warn('[tt] tikwm failed:', e.message); }

  const info = await ytdlp.probe(url, 'tiktok').catch((e) => { console.warn('[tt] yt-dlp failed:', e.message); return null; });
  if (!info) throw new UserError("Couldn't fetch that TikTok. Check the link (it must be public) and try again.");
  return ytdlpSource(url, 'tiktok', info);
}

// ───── Facebook ─────
const unesc = (s) => { try { return JSON.parse('"' + s + '"'); } catch { return s.replace(/\\\//g, '/').replace(/\\u0025/g, '%').replace(/&amp;/g, '&'); } };
const FB_PATTERNS = [/"browser_native_hd_url":"([^"]+)"/, /"playable_url_quality_hd":"([^"]+)"/, /hd_src:"([^"]+)"/,
  /"browser_native_sd_url":"([^"]+)"/, /"playable_url":"([^"]+)"/, /sd_src:"([^"]+)"/];

async function fbScrape(url) {
  const tries = [url, url.replace(/\/\/(www\.|web\.)?facebook\.com/, '//m.facebook.com')];
  for (const u of tries) {
    try {
      const res = await fetch(u, { redirect: 'follow', signal: AbortSignal.timeout(20000),
        headers: { 'user-agent': media.UA, 'accept-language': 'en-US,en;q=0.9', accept: 'text/html,application/xhtml+xml' } });
      const html = await res.text();
      for (const re of FB_PATTERNS) {
        const m = html.match(re);
        if (m) {
          const title = (html.match(/<meta property="og:title" content="([^"]*)"/) || [])[1] || '';
          const img = (html.match(/<meta property="og:image" content="([^"]*)"/) || [])[1] || '';
          return { src: unesc(m[1]), thumb: img.replace(/&amp;/g, '&'), title: title.replace(/&amp;/g, '&').replace(/&quot;/g, '"').replace(/&#039;/g, "'") };
        }
      }
    } catch (e) { console.warn('[fb] scrape failed:', e.message); }
  }
  return null;
}

async function facebook(url) {
  const info = await ytdlp.probe(url, 'facebook').catch((e) => { console.warn('[fb] yt-dlp failed:', e.message); return null; });
  if (info) return ytdlpSource(url, 'facebook', info);
  const s = await fbScrape(url);
  if (!s) throw new UserError("Couldn't fetch that Facebook video. It must be public (not private / group-only).");
  const getVideo = async (dir) => { const f = path.join(dir, 'video.mp4'); await media.fetchToFile(s.src, f); return { file: f, mime: 'video/mp4' }; };
  return { title: s.title, thumb: s.thumb, getVideo, getAudio: (dir) => audioFromVideo(getVideo, dir) };
}

// ───── Instagram ─────
async function instagram(url) {
  const u = new URL(url); u.search = ''; // drop ?igsh= tracking
  const clean = u.toString();
  try { return ytdlpSource(clean, 'instagram', await ytdlp.probe(clean, 'instagram')); }
  catch (e) {
    console.warn('[ig] yt-dlp failed:', e.message);
    throw new UserError("Couldn't fetch that Instagram post. It may be private, a photo-only post, or Instagram is blocking the server — try another link.");
  }
}

module.exports = { tiktok, facebook, instagram };
