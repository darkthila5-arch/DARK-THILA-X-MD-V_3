// .ai <question>  (needs ANTHROPIC_API_KEY; optional AI_MODEL, AI_DAILY_LIMIT)
const used = new Map(); // session + day -> questions asked

module.exports = {
  name: 'ai',
  desc: 'Ask the AI a question (.ai question)',
  async run({ sock, text, reply, prefix, s }) {
    const key = process.env.ANTHROPIC_API_KEY;
    if (!key) return reply('⚠️ AI is not set up on this server.');
    if (!text) return reply(`Type ${prefix}ai and your question`);
    const day = `${sock.sessionId}:${new Date().toDateString()}`;
    const n = used.get(day) || 0;
    if (n >= (Number(process.env.AI_DAILY_LIMIT) || 50)) return reply('⚠️ Today’s AI limit is used up.');
    used.set(day, n + 1);
    const r = await fetch('https://api.anthropic.com/v1/messages', {
      method: 'POST',
      headers: { 'x-api-key': key, 'anthropic-version': '2023-06-01', 'content-type': 'application/json' },
      body: JSON.stringify({
        model: process.env.AI_MODEL || 'claude-haiku-5-5', max_tokens: 1000,
        system: `You answer inside a WhatsApp chat. Be short and clear. ${s.sinhala ? 'Reply in Sinhala.' : 'Reply in the language of the question.'}`,
        messages: [{ role: 'user', content: text.slice(0, 2000) }]
      }),
      signal: AbortSignal.timeout(30000)
    });
    const j = await r.json().catch(() => ({}));
    if (!r.ok) throw new Error(j.error?.message || `AI request failed (${r.status})`);
    await reply((j.content || []).filter((c) => c.type === 'text').map((c) => c.text).join('') || 'No answer.');
  }
};
