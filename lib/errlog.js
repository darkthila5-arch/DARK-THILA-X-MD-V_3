// last 200 problems, shown on /sessions (cleared when the server restarts)
const items = [];
const add = (session, what, message) => {
  const text = String(message).slice(0, 200);
  const top = items[0];
  if (top && top.session === session && top.what === what && top.message === text) { top.at = Date.now(); return; } // same problem again
  items.unshift({ at: Date.now(), session, what, message: text });
  if (items.length > 200) items.pop();
};

// most of the bot reports problems with console.warn / console.error only, so copy those here too.
// Only text and Error messages are kept: some libraries print objects that hold encryption keys.
for (const [method, what] of [['warn', 'warning'], ['error', 'error']]) {
  const print = console[method].bind(console);
  console[method] = (...args) => {
    print(...args);
    const text = args.map((a) => (a instanceof Error ? a.message : typeof a === 'string' || typeof a === 'number' ? String(a) : ''))
      .filter(Boolean).join(' ').trim();
    if (!text || /password/i.test(text)) return; // never show passwords on the page
    const tag = text.match(/^\[([^\]]{1,40})\]\s*/); // "[main] ..." or "[boom] ..."
    add('-', tag ? tag[1] : what, tag ? text.slice(tag[0].length) || what : text);
  };
}

module.exports = { add, list: () => items };
