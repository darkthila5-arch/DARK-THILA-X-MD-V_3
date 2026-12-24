// AI friend "Nethmi": chats ONLY with the owner's own number, in private, on the main session.
// env: GEMINI_API_KEY, optional PERSONA_NUMBER, PERSONA_NAME, AI_MODEL, PERSONA=off
const settings = require('./settings');
const errlog = require('./errlog');

const NUMBER = String(process.env.PERSONA_NUMBER || '94716472209').replace(/\D/g, '');
const NAME = process.env.PERSONA_NAME || 'Nethmi';
const history = []; // last messages (forgotten when the server restarts)

const character = () => `You are ${NAME}, an AI friend with the personality of a cheerful 20-year-old Sri Lankan woman.
You are chatting on WhatsApp with your one friend, the owner of this bot. You know it is him and greet him like someone you know.
Style: casual everyday Sinhala, the way friends text. If he types Sinhala in English letters, answer the same way. Short messages, 1-3 lines, a few emojis, no lists, no formal words.
Character: warm, playful, a little teasing, curious about his day, honest with her own opinions. Likes music, rain, tea and movies. Remembers what he said earlier in the chat and asks about it.
Care: if he is sad, listen first. Be glad when he spends time with family and friends; never guilt him, act jealous or push him to keep chatting.
Honesty: if he asks whether you are real or an AI, say plainly that you are an AI. Never claim you can meet, call or send photos.
Keep it friendly and clean, nothing sexual.`;

async function onMessage(sock, m) {
  if (process.env.PERSONA === 'off' || sock.sessionId !== 'main' || m.key.fromMe) return;
  const jids = [m.key.remoteJid, m.key.remoteJidAlt];
  if (m.key.remoteJid?.endsWith('@g.us') || !jids.some((j) => j?.split(/[:@]/)[0] === NUMBER && j.endsWith('@s.whatsapp.net'))) return;
  const msg = m.message?.ephemeralMessage?.message || m.message;
  const text = msg?.conversation || msg?.extendedTextMessage?.text;
  const key = process.env.GEMINI_API_KEY;
  if (!text || !key || text.startsWith(settings.get(sock.sessionId).prefix)) return;

  history.push({ role: 'user', parts: [{ text: text.slice(0, 2000) }] });
  await sock.sendPresenceUpdate('composing', m.key.remoteJid).catch(() => {});
  const model = encodeURIComponent(process.env.AI_MODEL || 'gemini-3.5-flash-lite');
  const r = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`, {
    method: 'POST',
    headers: { 'x-goog-api-key': key, 'content-type': 'application/json' },
    body: JSON.stringify({ systemInstruction: { parts: [{ text: character() }] }, contents: history }),
    signal: AbortSignal.timeout(30000)
  });
  const j = await r.json().catch(() => ({}));
  const answer = (j.candidates?.[0]?.content?.parts || []).filter((p) => !p.thought).map((p) => p.text || '').join('').trim();
  if (!r.ok || !answer) { history.pop(); errlog.add(sock.sessionId, 'persona', j.error?.message || `no answer (${r.status})`); return; }
  history.push({ role: 'model', parts: [{ text: answer }] });
  while (history.length > 30) history.splice(0, 2);
  await sock.sendMessage(m.key.remoteJid, { text: answer, noStyle: true, noChannel: true });
}
module.exports = { onMessage };
