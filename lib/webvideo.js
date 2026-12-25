// Turns an uploaded video note into H.264 MP4, so every browser can show it (phone videos are often HEVC).
const path = require('path');
const fs = require('fs');
const media = require('./media');
const { UPLOAD_DIR } = require('./settings');

async function webVideo(url) {
  const m = /^\/media\/([\w.-]+)$/.exec(url || '');
  if (!m || m[1].endsWith('-web.mp4')) return url;
  const input = path.join(UPLOAD_DIR, path.basename(m[1]));
  const bin = media.ffmpegPath();
  if (!bin || !fs.existsSync(input)) return url;
  const name = m[1].replace(/\.\w+$/, '') + '-web.mp4';
  await media.exec(bin, ['-y', '-i', input, '-t', '60', '-vf', "crop='min(iw,ih)':'min(iw,ih)',scale=480:480,format=yuv420p",
    '-c:v', 'libx264', '-preset', 'veryfast', '-c:a', 'aac', '-movflags', '+faststart', path.join(UPLOAD_DIR, name)], { timeoutMs: 180000 });
  return '/media/' + name;
}
module.exports = webVideo;
