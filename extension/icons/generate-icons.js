// Run with: node generate-icons.js
// Generates icon16.png, icon48.png, icon128.png using the Canvas API (Node.js)
// Requires: npm install canvas  (only needed to regenerate icons)

const { createCanvas } = require('canvas');
const fs = require('fs');
const path = require('path');

function generateIcon(size) {
  const canvas = createCanvas(size, size);
  const ctx = canvas.getContext('2d');
  const r = size * 0.12; // corner radius

  // Background — Netflix red
  ctx.fillStyle = '#E50914';
  ctx.beginPath();
  ctx.moveTo(r, 0);
  ctx.lineTo(size - r, 0);
  ctx.quadraticCurveTo(size, 0, size, r);
  ctx.lineTo(size, size - r);
  ctx.quadraticCurveTo(size, size, size - r, size);
  ctx.lineTo(r, size);
  ctx.quadraticCurveTo(0, size, 0, size - r);
  ctx.lineTo(0, r);
  ctx.quadraticCurveTo(0, 0, r, 0);
  ctx.closePath();
  ctx.fill();

  // "S²" text
  ctx.fillStyle = '#FFFFFF';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.font = `bold ${Math.round(size * 0.45)}px Arial`;
  ctx.fillText('S²', size / 2, size / 2 + size * 0.03);

  return canvas.toBuffer('image/png');
}

for (const size of [16, 48, 128]) {
  const buf = generateIcon(size);
  const out = path.join(__dirname, `icon${size}.png`);
  fs.writeFileSync(out, buf);
  console.log(`wrote ${out}`);
}
