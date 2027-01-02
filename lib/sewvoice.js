// Sew's voice notes (main session only): Gemini TTS -> WAV -> ogg/opus, the format of a WhatsApp voice note.
// env (all optional): SEW_VOICE (Gemini voice name), TTS_MODEL, SEW_VOICE_REPLY=off
const fs = require('fs');
const path = require('path');
const media = require('./media');
const opts = require('./sewopts');

// did they ask for a voice message in words?
const asked = (text) => /(vou?i[cs]e|voic\b|වොයිස්)/i.test(text) &&
  /(ewan|evan|ewap|epan|evp|denna|dennako|danna|dapan|send|reply|one|ona|oni|kiyan|katha|එවන්න|එවපන්|දෙන්න|දාන්න|ඕන|ඕනේ|කියන්න|කතා)/i.test(text);
// voice replies switched on for this session (main only)
const can = (sid) => sid === 'main' && process.env.SEW_VOICE_REPLY !== 'off' && opts.get().voice;
// added when the words did not clearly ask for voice: she decides, so any spelling works
const OFFER = '\nYou can send voice notes, but only inside this reply: you can never send anything later. So never say "wait", "I am recording" or "I will send it". If they want a voice message now, or are still waiting for one you promised, add a line "VOICE: yes" and give the whole thing in this reply (for a story, the complete story, 12 to 18 sentences), written in Sinhala letters with no emojis.';
const chosen = (answer) => /^VOICE:\s*yes/im.test(answer);

// now and then she answers with a voice note on her own, more often at night or when she is feeling something.
// Only for small talk with her creator, and not twice within 20 minutes. SEW_VOICE_CHANCE=0 stops it.
let lastOwn = 0;
function onHerOwn(sid, { text, feeling, night, chat }) {
  const base = Number(process.env.SEW_VOICE_CHANCE ?? 0.12);
  if (!can(sid) || !chat || !(base > 0) || Date.now() - lastOwn < 20 * 60e3) return false;
  if (text.length > 120 || /https?:|\d{3,}|^\(|remind|මතක් කර/i.test(text)) return false;
  if (Math.random() >= base * (night || feeling !== 'normal' ? 2 : 1)) return false;
  lastOwn = Date.now();
  return true;
}

// main only; when they sent a voice note or asked for one
const wanted = (sid, isVoice, text) => sid === 'main' && process.env.SEW_VOICE_REPLY !== 'off' && opts.get().voice && (isVoice || asked(String(text || '')));

// added to her instructions when the reply is going to be spoken
const NOTE = '\nThis reply will be SPOKEN as a voice note in your own voice, so you can send voice messages. Write only the words you say, in Sinhala letters (English words are fine), short and natural, with no emojis. But if they ask for a story, tell the whole story from start to end (about 12 to 18 sentences, gentle and child friendly for a children\'s story); the 1-2 line limit does not apply then. Where it really fits (not every time) you may put <laugh>, <giggle>, <sigh> or <short pause> inside the sentence. Also add one line "TONE: <2-5 English words for how your voice sounds now, from your mood and the time>".';

// those tags belong to the voice only: this removes them for the chat log and for a text reply
const plain = (text) => String(text).replace(/<[^<>\n]{1,30}>/g, '').replace(/[ \t]{2,}/g, ' ').trim();
const toneOf = (answer) => (answer.match(/^TONE:\s*([A-Za-z ,'-]{2,60})/m)?.[1] || '').trim();

const spoken = (text) => String(text).replace(/<(?!(laugh|giggle|sigh|short pause)>)[^<>\n]{1,30}>/g, '').replace(/[\p{Extended_Pictographic}\uFE0F\u20E3*_~`]/gu, '').replace(/\s+/g, ' ').trim().slice(0, 2500);

async function make(text, tone) {
  const words = spoken(text);
  if (!words) throw new Error('nothing to say');
  const r = await fetch('https://generativelanguage.googleapis.com/v1beta/interactions', {
    method: 'POST',
    headers: { 'x-goog-api-key': process.env.GEMINI_API_KEY, 'content-type': 'application/json' },
    body: JSON.stringify({
      model: process.env.TTS_MODEL || 'gemini-3.8-flash-lite-tts',
      input: [{ type: 'user_input', content: [{ type: 'text', text: words, annotations: [{ type: 'speech_metadata', style: tone || 'casual, friendly' }] }] }],
      response_format: { type: 'audio' },
      generation_config: { speech_config: [{ voice: process.env.SEW_VOICE || 'Leda' }] }
    }),
    signal: AbortSignal.timeout(120000)
  });
  const j = await r.json().catch(() => ({}));
  const audio = (j.steps || []).filter((s) => s.type === 'model_output').flatMap((s) => s.content || []).filter((c) => c.type === 'audio').pop();
  if (!r.ok || !audio?.data) throw new Error(j.error?.message || `no audio (${r.status})`);

  const bin = media.ffmpegPath();
  if (!bin) throw new Error('ffmpeg not available');
  const w = media.workDir();
  try {
    const from = path.join(w.dir, 'in.wav'), to = path.join(w.dir, 'out.ogg');
    fs.writeFileSync(from, Buffer.from(audio.data, 'base64'));
    await media.exec(bin, ['-y', '-i', from, '-vn', '-c:a', 'libopus', '-b:a', '32k', '-ac', '1', '-ar', '48000', to]);
    return fs.readFileSync(to);
  } finally { w.cleanup(); }
}

module.exports = { onHerOwn, can, OFFER, chosen, wanted, make, asked, spoken, plain, toneOf, NOTE };
