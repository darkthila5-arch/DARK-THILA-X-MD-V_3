// .alive වලට යන voice note / video note එක WhatsApp ගන්න format එකට හරවනවා (ffmpeg)
const fs = require('fs');
const path = require('path');
const media = require('./media');
const { UPLOAD_DIR } = require('./settings');

// file එකේ මුල් bytes වලින් ඇත්ත වර්ගය හොයනවා (නම විශ්වාස කරන්නේ නැහැ)
function detect(buf) {
  const at = (i, n) => buf.subarray(i, i + n).toString('latin1');
  if (at(0, 4) === 'OggS') return { ext: 'ogg', kinds: ['audio'] };
  if (at(0, 3) === 'ID3' || (buf[0] === 0xff && (buf[1] & 0xe0) === 0xe0)) return { ext: 'mp3', kinds: ['audio'] };
  if (at(0, 4) === 'RIFF' && at(8, 4) === 'WAVE') return { ext: 'wav', kinds: ['audio'] };
  if (at(4, 4) === 'ftyp') return { ext: 'mp4', kinds: ['audio', 'video'] };
  if (buf.readUInt32BE(0) === 0x1a45dfa3) return { ext: 'webm', kinds: ['audio', 'video'] };
  return null;
}

const cache = new Map();

async function prepare(src, kind) {
  const key = kind + src;
  if (cache.has(key)) return cache.get(key);
  const file = path.join(UPLOAD_DIR, path.basename(src));
  const raw = fs.readFileSync(file);
  if (raw.length < 12 || !detect(raw)?.kinds.includes(kind)) throw new Error('unsupported file');
  const bin = media.ffmpegPath();
  if (!bin) throw new Error('ffmpeg not available');
  const { dir, cleanup } = media.workDir();
  try {
    const out = path.join(dir, kind === 'audio' ? 'voice.ogg' : 'note.mp4');
    const args = kind === 'audio'
      ? ['-vn', '-t', '300', '-ac', '1', '-ar', '48000', '-c:a', 'libopus', '-b:a', '48k']
      : ['-t', '60', '-vf', 'crop=min(iw\\,ih):min(iw\\,ih),scale=480:480', '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-preset', 'veryfast', '-crf', '28', '-c:a', 'aac', '-b:a', '96k', '-movflags', '+faststart'];
    await media.exec(bin, ['-y', '-protocol_whitelist', 'file', '-i', file, ...args, out], { timeoutMs: 180000 });
    const buf = fs.readFileSync(out);
    cache.set(key, buf);
    if (cache.size > 10) cache.delete(cache.keys().next().value);
    return buf;
  } finally { cleanup(); }
}

module.exports = { prepare, detect };
