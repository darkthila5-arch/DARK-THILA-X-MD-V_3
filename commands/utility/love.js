// .love -> I, heart, U drawn with braille dots
const { play, reveal } = require('../../lib/asciiAnim');

// turns a picture made of "#" into braille dots (each character = 2 x 4 dots)
function dots(rows) {
  const bits = [[1, 8], [2, 16], [4, 32], [64, 128]];
  const width = Math.max(...rows.map((r) => r.length));
  const out = [];
  for (let y = 0; y < rows.length; y += 4) {
    let line = '';
    for (let x = 0; x < width; x += 2) {
      let c = 0;
      for (let dy = 0; dy < 4; dy++) for (let dx = 0; dx < 2; dx++) if (rows[y + dy]?.[x + dx] === '#') c |= bits[dy][dx];
      line += String.fromCharCode(0x2800 + c);
    }
    out.push(line);
  }
  return out.join('\n');
}

// shapes are drawn by maths, so they stay smooth
const grid = (w, h, on) => Array.from({ length: h }, (_, y) => Array.from({ length: w }, (_, x) => (on(x, y) ? '#' : ' ')).join(''));
const I = dots(grid(32, 32, (x, y) => x >= 4 && x < 28 && (y < 6 || y >= 26 || (x >= 12 && x < 20))));
const HEART = dots(grid(36, 32, (px, py) => {
  const x = (px - 17.5) / 15, y = (14 - py) / 14;
  return (x * x + y * y - 1) ** 3 - x * x * y ** 3 <= 0;
}));
const U = dots(grid(32, 32, (x, y) => {
  const d = Math.hypot(x - 15.5, y - 19);
  return y < 19 ? (x >= 4 && x < 10) || (x >= 22 && x < 28) : d >= 6 && d <= 12;
}));

module.exports = {
  name: 'love',
  desc: 'Animated dot-art love',
  run: (ctx) => {
    // I, heart, U build up under each other (nothing disappears), 3 steps each
    const done = [];
    const frames = [];
    for (const art of [I, HEART, U]) {
      const part = art.replace(/(\n\u2800+)+$/, ''); // no empty rows at the bottom
      for (const step of reveal(part, 3)) frames.push([...done, step].join('\n\n'));
      done.push(part);
    }
    // the last frame keeps I, heart and U, with the words under them
    frames.push(`${done.join('\n\n')}\n\n💖 *I LOVE YOU* 💖\n\n> ${ctx.s.footer}`);
    return play(ctx, frames);
  }
};
