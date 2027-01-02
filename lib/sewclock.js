// Tells Sew plainly what part of the day it is, so she does not say good night at noon.
const zone = () => process.env.TIMEZONE || 'Asia/Colombo';
const hourAt = (t) => Number(new Intl.DateTimeFormat('en-GB', { hour: 'numeric', hourCycle: 'h23', timeZone: zone() }).format(t));
const part = (h) => (h >= 4 && h < 12 ? 'morning (උදේ)' : h >= 12 && h < 15 ? 'midday (දවල්)' : h >= 15 && h < 19 ? 'evening (හවස)' : 'night (රෑ)');
const isNight = (t = Date.now()) => { const h = hourAt(t); return h >= 21 || h < 4; };

// lastAt: when they wrote before this message
function note(lastAt, t = Date.now()) {
  const clock = new Intl.DateTimeFormat('en-US', { weekday: 'long', hour: 'numeric', minute: '2-digit', timeZone: zone() }).format(t);
  const mins = lastAt ? Math.round((t - lastAt) / 60e3) : 0;
  const gap = mins >= 60 ? ` Their last message before this was about ${mins < 1440 ? `${Math.round(mins / 60)} hours` : `${Math.round(mins / 1440)} days`} ago, so older lines in the chat may belong to another time of day.` : '';
  return `\n\nRight now it is ${clock}, ${part(hourAt(t))} in Sri Lanka.${gap} Anything you say about the time, meals, sleep or greetings must fit this exact time, whatever older messages said. Do not mention the time unless it fits naturally.`;
}
module.exports = { note, isNight };
