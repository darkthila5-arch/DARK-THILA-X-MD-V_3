// Sew remembers plans people mention ("exam tomorrow") and asks about them after the day has passed (main session only).
// She writes them herself as a "PLAN: YYYY-MM-DD | what" line; kept in the chat's memory (sew.json).
const dayOf = (t) => new Date(t).toLocaleDateString('en-CA', { timeZone: process.env.TIMEZONE || 'Asia/Colombo' });
const LINE = /^PLAN:\s*(\d{4}-\d{2}-\d{2})\s*\|\s*(.+)$/gm;

const note = () => `\nToday's date is ${dayOf(Date.now())}. If the newest message mentions their own coming plan with a clear day (exam, trip, interview, match), add a line "PLAN: <YYYY-MM-DD> | <2-5 words, what it is, in Sinhala letters>". Never for health, religion, politics or money.`;

function keep(c, who, answer) {
  for (const [, date, what] of answer.matchAll(LINE)) {
    if (date < dayOf(Date.now()) || date > dayOf(Date.now() + 120 * 864e5)) continue;
    const list = ((c.plans = c.plans || {})[who] = c.plans[who] || []);
    const text = what.trim().slice(0, 60);
    if (!list.some((p) => p.date === date && p.what === text)) list.push({ date, what: text });
    c.plans[who] = list.slice(-10);
  }
}
// a plan whose day is over (not more than a week ago)
function due(c, who) {
  const today = dayOf(Date.now()), oldest = dayOf(Date.now() - 7 * 864e5);
  return (c.plans?.[who] || []).find((p) => p.date < today && p.date >= oldest) || null;
}
const done = (c, who, plan) => { if (c.plans?.[who]) c.plans[who] = c.plans[who].filter((p) => p !== plan); };
const ask = (p) => `\nOn ${p.date} they had this plan: "${p.what}". Naturally ask how it went, once, unless they already told you or they are upset right now.`;

module.exports = { note, keep, due, done, ask };
