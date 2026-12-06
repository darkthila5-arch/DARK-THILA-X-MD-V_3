// .news -> top headlines from every source in one message
const { SOURCES, headlines, list } = require('../../lib/news');
module.exports = {
  name: 'news', aliases: ['latestnews'], desc: 'Latest Sri Lanka news (all sources)',
  async run({ reply, s, prefix }) {
    const keys = Object.keys(SOURCES);
    const res = await Promise.allSettled(keys.map((k) => headlines(k, 3)));
    const parts = [];
    res.forEach((r, i) => {
      if (r.status === 'fulfilled' && r.value.length) parts.push(`${SOURCES[keys[i]].emoji} *${SOURCES[keys[i]].name}*\n\n${list(r.value)}`);
    });
    if (!parts.length) return reply("❌ Couldn't load the news right now. Please try again in a minute.");
    await reply(`📰 *LATEST NEWS*\n━━━━━━━━━━━━━━━\n\n${parts.join('\n\n──────────────\n\n')}\n\n_More: ${prefix}hiru · ${prefix}derana · ${prefix}itn · ${prefix}newson_\n\n${s.footer}`);
  }
};
