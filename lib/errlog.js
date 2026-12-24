// last 100 problems, shown on /sessions (cleared when the server restarts)
const items = [];
const add = (session, what, message) => {
  items.unshift({ at: Date.now(), session, what, message: String(message).slice(0, 200) });
  if (items.length > 100) items.pop();
};
module.exports = { add, list: () => items };
