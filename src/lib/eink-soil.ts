export function mulberry32(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function drawStone(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  radius: number,
  random: () => number,
) {
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate((random() - 0.5) * 1.5);
  ctx.scale(1, 0.57 + random() * 0.4);
  ctx.globalAlpha = 0.64 + random() * 0.33;
  const count = 7 + Math.floor(random() * 4);
  const points = Array.from({ length: count }, (_, i) => {
    const angle = ((i + random() * 0.35) / count) * Math.PI * 2;
    const r = radius * (0.77 + random() * 0.3);
    return { x: Math.cos(angle) * r, y: Math.sin(angle) * r };
  });
  const last = points[count - 1];
  ctx.beginPath();
  ctx.moveTo((last.x + points[0].x) / 2, (last.y + points[0].y) / 2);
  for (let i = 0; i < count; i++) {
    const p = points[i];
    const next = points[(i + 1) % count];
    ctx.quadraticCurveTo(p.x, p.y, (p.x + next.x) / 2, (p.y + next.y) / 2);
  }
  ctx.closePath();
  ctx.fill();
  if (radius > 10) {
    // Knock a narrow chipped facet out of the ink, starting at the edge.
    ctx.clip();
    ctx.globalCompositeOperation = 'destination-out';
    ctx.globalAlpha = 1;
    const faces = random() < 0.45 ? 2 : 1;
    for (let i = 0; i < faces; i++) {
      const angle = random() * Math.PI * 2;
      const dx = Math.cos(angle);
      const dy = Math.sin(angle);
      ctx.beginPath();
      ctx.moveTo(radius * dx - dy, radius * dy + dx);
      ctx.lineTo(radius * dx * 0.57, radius * dy * 0.57);
      ctx.lineTo(radius * dx * 0.18 - dy * 1.6, radius * dy * 0.18 + dx * 1.6);
      ctx.lineTo(radius * dx + dy * 1.2, radius * dy - dx * 1.2);
      ctx.closePath();
      ctx.fill();
    }
  }
  ctx.restore();
}

export function drawSoilBand(
  ctx: CanvasRenderingContext2D,
  width: number,
  bandHeight: number,
  bandIndex: number,
): void {
  const random = mulberry32(15371 + bandIndex * 2053);
  const area = width * bandHeight;
  ctx.save();
  ctx.fillStyle = '#fff';
  ctx.strokeStyle = '#fff';
  ctx.lineCap = 'round';

  if (bandIndex === 0) {
    for (let x = -3; x < width; x += 3 + random() * 9) {
      const endX = x + (random() - 0.5) * 9;
      const depth = 3 + random() ** 2 * 17;
      ctx.globalAlpha = 0.54 + random() * 0.42;
      ctx.lineWidth = 0.7 + random() * 0.8;
      ctx.beginPath();
      ctx.moveTo(x, -1);
      ctx.quadraticCurveTo(x + 3, depth * 0.4, endX, depth);
      if (random() < 0.32) {
        ctx.moveTo((x + endX) / 2 + 1, depth * 0.55);
        ctx.lineTo(endX + (random() - 0.5) * 8, depth * 0.88);
      }
      ctx.stroke();
    }
    for (let i = 0; i < width * 1.25; i++) {
      const y = random() ** 2.7 * 58;
      const size = 0.65 + random() * 1.85;
      ctx.globalAlpha = 0.45 + random() * 0.5;
      ctx.fillRect(random() * width, y, size, size * (0.5 + random() * 0.9));
    }
  }

  // A few stretches of exposed sediment. Gaps within each line let it dissolve into grit.
  for (let layer = 0; layer < area / 85000; layer++) {
    const startX = random() * width - 60;
    const startY = 12 + random() * (bandHeight - 24);
    const slope = (random() - 0.5) * 0.21;
    const length = 32 + random() ** 1.4 * 230;
    const phase = random() * Math.PI * 2;
    ctx.lineWidth = 0.95 + random() * 0.65;
    for (let x = 0; x < length; x += 3 + random() ** 2 * 12) {
      const y = startY + slope * x + 3 * Math.sin(phase + x * 0.047);
      ctx.globalAlpha = 0.44 + random() * 0.28;
      ctx.beginPath();
      ctx.moveTo(startX + x, y);
      ctx.lineTo(startX + x + 0.8 + random() * 3, y + (random() - 0.5) * 1.2);
      ctx.stroke();
    }
  }

  for (let i = 0; i < area / 1700; i++) {
    const size = 0.7 + random() ** 2 * 2.4;
    const x = random() * width;
    const y = random() * bandHeight;
    ctx.globalAlpha = 0.46 + random() * 0.45;
    ctx.beginPath();
    ctx.ellipse(x, y, size * 0.78, size * 0.55, random() * Math.PI, 0, Math.PI * 2);
    ctx.fill();
  }

  for (let i = 0; i < area / 9000; i++) {
    const radius = 1.8 + random() ** 2.8 * 7;
    const y = radius + random() * (bandHeight - 2 * radius);
    drawStone(ctx, random() * width, y, radius, random);
  }

  for (let x = random() * 310; x < width; x += 230 + random() * 260) {
    const y = bandHeight * (0.15 + random() * 0.7);
    const radius = 14 + random() * 12;
    drawStone(ctx, x, y, radius, random);
    const drift = (random() - 0.5) * 34;
    const direction = random() < 0.5 ? -1 : 1;
    const count = 4 + Math.floor(random() * 9);
    for (let i = 0; i < count; i++) {
      const spread = random();
      const gx = x + direction * (radius + 62 * spread) + (random() - 0.5) * 22;
      const gy = y + drift * spread + (random() - 0.5) * 21;
      drawStone(ctx, gx, gy, 1.4 + random() ** 2 * 4.6, random);
    }
  }
  ctx.restore();
}
