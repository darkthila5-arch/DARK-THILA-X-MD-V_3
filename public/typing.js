// typing animation for every element with data-type="word|word|word"
for (const el of document.querySelectorAll('[data-type]')) {
  const words = el.dataset.type.split('|');
  let w = 0, n = 0, dir = 1;
  (function type() {
    const chars = Array.from(words[w]); // whole emojis, not halves
    n += dir;
    el.textContent = chars.slice(0, n).join('');
    let wait = dir > 0 ? 85 : 40;
    if (n >= chars.length) { dir = -1; wait = 1500; } else if (n <= 0) { dir = 1; w = (w + 1) % words.length; wait = 300; }
    setTimeout(type, wait);
  })();
}
