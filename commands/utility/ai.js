// .ai <question>  (free: GEMINI_API_KEY from Google AI Studio; optional AI_MODEL, AI_DAILY_LIMIT)
const used = new Map(); // session + day -> questions asked

module.exports = {
  name: 'ai',
  desc: 'Ask the AI a question (.ai question)',
  async run({ sock, text, reply, prefix, s }) {
    const key = process.env.GEMINI_API_KEY;
    if (!key) return reply('⚠️ AI is not set up on this server.');
    if (!text) return reply(`Type ${prefix}ai and your question`);
    const day = `${sock.sessionId}:${new Date().toDateString()}`;
    const n = used.get(day) || 0;
    if (n >= (Number(process.env.AI_DAILY_LIMIT) || 50)) return reply('⚠️ Today’s AI limit is used up.');
    used.set(day, n + 1);
    const model = encodeURIComponent(process.env.AI_MODEL || 'gemini-3.5-flash-lite');
    const r = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`, {
      method: 'POST',
      headers: { 'x-goog-api-key': key, 'content-type': 'application/json' },
      body: JSON.stringify({
        systemInstruction: { parts: [{ text: `You answer inside a WhatsApp chat. Be short and clear. ${s.sinhala ? 'Reply in Sinhala.' : 'Reply in the language of the question.'}` }] },
        contents: [{ role: 'user', parts: [{ text: text.slice(0, 2000) }] }]
      }),
      signal: AbortSignal.timeout(30000)
    });
    const j = await r.json().catch(() => ({}));
    if (r.status === 429) return reply('⚠️ The free AI limit is reached. Try again later.');
    if (!r.ok) throw new Error(j.error?.message || `AI request failed (${r.status})`);
    await reply((j.candidates?.[0]?.content?.parts || []).filter((p) => !p.thought).map((p) => p.text || '').join('') || 'No answer.');
  }
};
