import { drawTreeRoots } from './eink-roots';
import { drawSoilBand, mulberry32 } from './eink-soil';

interface Point {
  x: number;
  y: number;
}

interface BranchAnchor {
  leafBase: Point;
  x: number;
  y: number;
  side: 'left' | 'right';
  labelReveal: number;
}

interface LandscapeLayout {
  anchors: Record<BranchId, BranchAnchor>;
  perch: Point & { scale: number };
  ground: Point & { scale: number; flip: boolean };
}

export interface BranchChangeDetail {
  selected: string;
  side: 'left' | 'right';
  routeKey?: string;
}

interface TypingWord {
  text: string;
  x: number;
}

interface TypingRun {
  words: TypingWord[];
  totalChars: number;
  font: string;
  letterSpacing: string;
  color: string;
  baselineY: number;
  top: number;
  height: number;
  startMs: number;
  charMs: number;
  showCaret: boolean;
  isFinalCaret: boolean;
}

const BRANCH_IDS = ['work', 'projects', 'writing', 'library', 'about', 'homepages'] as const;
type BranchId = (typeof BRANCH_IDS)[number];
// Left, top, right and bottom in CSS pixels.
type Rect = [number, number, number, number];

const LOAD_DURATION_MS = 3500;
const PAPER_RGB: [number, number, number] = [42 / 255, 40 / 255, 44 / 255];
const INK_RGB: [number, number, number] = [188 / 255, 192 / 255, 200 / 255];

const clamp01 = (v: number) => Math.max(0, Math.min(1, v));
const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
const easeOutCubic = (t: number) => 1 - Math.pow(1 - clamp01(t), 3);
const easeInOutCubic = (t: number) => {
  const x = clamp01(t);
  return x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2;
};
// Gentle zero-jerk start with a long, feather-soft deceleration (C-infinity smooth)
const easeGlide = (t: number) => {
  const x = clamp01(t);
  if (x <= 0) return 0;
  if (x >= 1) return 1;
  const u = Math.pow(x, 0.78);
  return u * u * (3 - 2 * u);
};

function createLacyStamp(options?: CanvasRenderingContext2DSettings): HTMLCanvasElement {
  const c = document.createElement('canvas');
  c.width = 96;
  c.height = 96;
  const x = c.getContext('2d', options)!;
  // Red channel ~0.24 signals lacy foliage to the fragment shader; solid ink uses pure white (R=1).
  const g = x.createRadialGradient(48, 48, 2, 48, 48, 46);
  g.addColorStop(0, 'rgba(60, 255, 255, 0.96)');
  g.addColorStop(0.5, 'rgba(60, 255, 255, 0.78)');
  g.addColorStop(0.78, 'rgba(60, 255, 255, 0.34)');
  g.addColorStop(1, 'rgba(60, 255, 255, 0)');
  x.fillStyle = g;
  x.fillRect(0, 0, 96, 96);
  return c;
}

function sampleQuadratic(p0: Point, p1: Point, p2: Point, steps = 16): Point[] {
  const pts: Point[] = [];
  for (let i = 0; i <= steps; i++) {
    const t = i / steps;
    const u = 1 - t;
    pts.push({
      x: u * u * p0.x + 2 * u * t * p1.x + t * t * p2.x,
      y: u * u * p0.y + 2 * u * t * p1.y + t * t * p2.y,
    });
  }
  return pts;
}

function sampleCubic(p0: Point, p1: Point, p2: Point, p3: Point, steps = 22): Point[] {
  const pts: Point[] = [];
  for (let i = 0; i <= steps; i++) {
    const t = i / steps;
    const u = 1 - t;
    pts.push({
      x: u * u * u * p0.x + 3 * u * u * t * p1.x + 3 * u * t * t * p2.x + t * t * t * p3.x,
      y: u * u * u * p0.y + 3 * u * u * t * p1.y + 3 * u * t * t * p2.y + t * t * t * p3.y,
    });
  }
  return pts;
}

function drawTaperedStroke(
  ctx: CanvasRenderingContext2D,
  pts: Point[],
  widths: number[],
  growT: number,
  color = '#ffffff',
) {
  if (growT <= 0.001 || pts.length < 2) return;
  const totalSegs = pts.length - 1;
  const exact = clamp01(growT) * totalSegs;
  const full = Math.floor(exact);
  const frac = exact - full;
  const drawPts = pts.slice(0, full + 1);
  const drawW = widths.slice(0, full + 1);
  if (frac > 0.001 && full < totalSegs) {
    drawPts.push({
      x: lerp(pts[full].x, pts[full + 1].x, frac),
      y: lerp(pts[full].y, pts[full + 1].y, frac),
    });
    drawW.push(lerp(widths[full], widths[full + 1], frac));
  }
  if (drawPts.length < 2) return;

  const n = drawPts.length;
  const left: Point[] = [];
  const right: Point[] = [];
  for (let i = 0; i < n; i++) {
    const p0 = drawPts[Math.max(0, i - 1)];
    const p1 = drawPts[Math.min(n - 1, i + 1)];
    let dx = p1.x - p0.x;
    let dy = p1.y - p0.y;
    const len = Math.hypot(dx, dy) || 1;
    dx /= len;
    dy /= len;
    const nx = -dy;
    const ny = dx;
    const hw = drawW[i] * 0.5;
    left.push({ x: drawPts[i].x + nx * hw, y: drawPts[i].y + ny * hw });
    right.push({ x: drawPts[i].x - nx * hw, y: drawPts[i].y - ny * hw });
  }
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.moveTo(left[0].x, left[0].y);
  for (let i = 1; i < n; i++) ctx.lineTo(left[i].x, left[i].y);
  const tip = drawPts[n - 1];
  ctx.arc(tip.x, tip.y, drawW[n - 1] * 0.5, 0, Math.PI * 2);
  for (let i = n - 1; i >= 0; i--) ctx.lineTo(right[i].x, right[i].y);
  ctx.closePath();
  ctx.fill();
}

function drawLeaf(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  angle: number,
  len: number,
  wid: number,
  scale = 1,
) {
  if (scale <= 0.01) return;
  const L = len * scale;
  const W = wid * scale;
  const c = Math.cos(angle);
  const s = Math.sin(angle);
  const x1 = x + c * L;
  const y1 = y + s * L;
  const mx = x + c * L * 0.48;
  const my = y + s * L * 0.48;
  ctx.fillStyle = '#ffffff';
  ctx.beginPath();
  ctx.moveTo(x, y);
  ctx.quadraticCurveTo(mx - s * W, my + c * W, x1, y1);
  ctx.quadraticCurveTo(mx + s * W, my - c * W, x, y);
  ctx.fill();
}

function drawMeadow(
  ctx: CanvasRenderingContext2D,
  w: number,
  baseY: number,
  growT: number,
  scaleY: number,
  camX: number,
  catX: number,
  catGrassT: number,
) {
  if (growT <= 0.001 && catGrassT <= 0.001) return;
  const worldCenter = w * 0.5;
  const worldMin = -w * 0.42;
  const worldSpan = w - 2 * worldMin;
  const count = Math.min(960, Math.floor(worldSpan / 3));
  ctx.fillStyle = '#ffffff';

  // Cozy initial ground tuft right under the bottom cat before the full meadow sweeps out
  if (catGrassT > 0.001) {
    const tuftSpan = Math.min(95, Math.max(52, w * 0.075)) * easeOutCubic(catGrassT);
    ctx.beginPath();
    ctx.moveTo(catX - tuftSpan, baseY + 3);
    for (let x = catX - tuftSpan; x <= catX + tuftSpan; x += 10) {
      const env = Math.exp(-Math.pow((x - catX) / Math.max(18, tuftSpan * 0.65), 2));
      const bump = Math.sin(x * 0.04) * 1.1;
      ctx.lineTo(x, baseY - 3.2 * scaleY * env + bump);
    }
    ctx.lineTo(catX + tuftSpan, baseY + 3);
    ctx.closePath();
    ctx.fill();
  }

  // Panoramic ground hill spanning beyond both bezels so panning reveals continuous meadow
  if (growT > 0.001) {
    const gT = easeOutCubic(clamp01(growT / 0.62));
    const halfSpan = worldSpan * 0.5 * gT;
    const xStart = worldCenter - halfSpan;
    const xEnd = worldCenter + halfSpan;
    ctx.beginPath();
    ctx.moveTo(xStart + camX, baseY + 3);
    for (let wx = xStart; wx <= xEnd; wx += 12) {
      const mound =
        Math.exp(-Math.pow((wx - worldCenter) / (w * 0.24), 2)) * 5.2 * scaleY +
        Math.exp(-Math.pow((wx - w * 0.04) / (w * 0.22), 2)) * 3.2 * scaleY +
        Math.exp(-Math.pow((wx - w * 0.96) / (w * 0.22), 2)) * 3.2 * scaleY;
      const bump = Math.sin(wx * 0.024) * 1.5 + Math.cos(wx * 0.071) * 0.65;
      ctx.lineTo(wx + camX, baseY - mound + bump);
    }
    // Scrolling can expose the underside of the grass above the bezel.
    for (let wx = xEnd; wx >= xStart; wx -= 8) {
      const edge = 5 + Math.sin(wx * 0.043) * 2.4 + Math.cos(wx * 0.13) * 1.3;
      ctx.lineTo(wx + camX, baseY + edge);
    }
    ctx.closePath();
    ctx.fill();
  }

  const r2 = mulberry32(9913);
  const bladeScale = Math.max(0.95, Math.min(1.65, scaleY));
  const catPatchRadius = Math.min(88, Math.max(50, w * 0.07));
  for (let i = 0; i < count; i++) {
    // Consume fixed PRNG draws per blade so earlier growth & panning never shift blades
    const wx = worldMin + r2() * worldSpan;
    const rHeight = r2();
    const rLean = r2();
    const rWidth = r2();
    const rStalk = i % 19 === 0 ? r2() : 0;

    const gx = wx + camX;
    const distFromTree = Math.abs(wx - worldCenter) / (worldSpan * 0.5);
    const treeLocalT = growT > 0.001 ? easeOutCubic(clamp01((growT - distFromTree * 0.42) / 0.36)) : 0;
    const distFromCat = Math.abs(gx - catX);
    const catLocalT =
      catGrassT > 0.001 && distFromCat < catPatchRadius
        ? easeOutCubic(clamp01((catGrassT - (distFromCat / catPatchRadius) * 0.35) / 0.65)) * 0.85
        : 0;
    const localT = Math.max(treeLocalT, catLocalT);
    if (localT <= 0.01) continue;
    const centerBoost = Math.exp(-Math.pow((wx - worldCenter) / (w * 0.24), 2));
    const tuftBoost =
      Math.exp(-Math.pow((wx + w * 0.16) / (w * 0.11), 2)) * 0.6 +
      Math.exp(-Math.pow((wx - w * 0.14) / (w * 0.1), 2)) * 0.65 +
      Math.exp(-Math.pow((wx - w * 0.86) / (w * 0.1), 2)) * 0.65 +
      Math.exp(-Math.pow((wx - w * 1.16) / (w * 0.11), 2)) * 0.6;
    const hBlade = (9 + rHeight * 24 * (0.45 + 0.8 * centerBoost + tuftBoost)) * bladeScale;
    const lean = (rLean - 0.5) * 12 * bladeScale;
    const bw = (0.9 + rWidth * 1.05) * Math.min(1.3, bladeScale);
    const curH = hBlade * localT;
    const y0 = baseY + 3;
    ctx.beginPath();
    ctx.moveTo(gx - bw * 0.5, y0);
    ctx.quadraticCurveTo(gx + lean * 0.4 * localT, y0 - curH * 0.55, gx + lean * localT, y0 - curH);
    ctx.quadraticCurveTo(
      gx + lean * 0.4 * localT + bw * 0.65,
      y0 - curH * 0.55,
      gx + bw * 0.5,
      y0,
    );
    ctx.closePath();
    ctx.fill();

    if (i % 19 === 0 && treeLocalT > 0.5) {
      const stalkH = (26 + rStalk * 22) * bladeScale * treeLocalT;
      const sx = gx + lean * 1.3 * treeLocalT;
      const sy = y0 - stalkH;
      const fl = easeOutCubic((treeLocalT - 0.5) / 0.5) * Math.min(1.35, bladeScale);
      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = 1.05 * Math.min(1.25, bladeScale);
      ctx.beginPath();
      ctx.moveTo(gx, y0);
      ctx.quadraticCurveTo(gx + lean * 0.4, y0 - stalkH * 0.55, sx, sy);
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(sx, sy, 2.5 * fl, 0, Math.PI * 2);
      ctx.arc(sx - 1.8 * fl, sy + 1.5 * fl, 1.5 * fl, 0, Math.PI * 2);
      ctx.arc(sx + 1.8 * fl, sy + 1.3 * fl, 1.5 * fl, 0, Math.PI * 2);
      ctx.fill();
    }
  }
}

function drawSeatedCat(
  ctx: CanvasRenderingContext2D,
  cx: number,
  baseY: number,
  scale: number,
  growT: number,
  opts: {
    flip?: boolean;
    lookUp?: number;
    tailStyle?: 'hang' | 'raised' | 'curl';
    chubby?: number;
    tailSwish?: number;
    earTwitch?: number;
  } = {},
) {
  if (growT <= 0.01) return;
  const { flip = false, lookUp = 0, tailStyle = 'curl', chubby = 0, tailSwish = 0, earTwitch = 0 } = opts;
  const t = easeOutCubic(clamp01(growT));
  const lookT = clamp01(lookUp);
  const chub = clamp01(chubby);

  ctx.save();
  ctx.translate(cx, baseY);
  if (flip) ctx.scale(-1, 1);
  ctx.scale(scale, scale);

  const maxH = 178;
  const revealStartY = tailStyle === 'hang' ? 88 : 26;
  const revealY = lerp(revealStartY, -maxH, t);
  ctx.beginPath();
  ctx.rect(-135, revealY, 270, maxH + 180);
  ctx.clip();

  // 1. Seated feline torso + rounded neck collar centered on the head pivot (1, -96)
  // Interpolates smoothly from slender perched feline (chub=0) to plump pear-shaped loaf (chub=1)
  ctx.fillStyle = '#ffffff';
  ctx.beginPath();
  ctx.moveTo(lerp(-34, -52, chub), 2);
  ctx.bezierCurveTo(
    lerp(-48, -76, chub),
    lerp(-14, -10, chub),
    lerp(-44, -74, chub),
    lerp(-48, -52, chub),
    lerp(-28, -46, chub),
    lerp(-74, -78, chub),
  );
  ctx.bezierCurveTo(
    lerp(-22, -34, chub),
    lerp(-85, -89, chub),
    lerp(-18, -24, chub),
    lerp(-92, -96, chub),
    lerp(-14, -16, chub),
    lerp(-99, -100, chub),
  );
  ctx.quadraticCurveTo(lerp(1, 2, chub), -108, lerp(16, 20, chub), -91);
  ctx.bezierCurveTo(
    lerp(24, 34, chub),
    -76,
    lerp(28, 46, chub),
    lerp(-56, -50, chub),
    lerp(23, 42, chub),
    lerp(-30, -22, chub),
  );
  ctx.bezierCurveTo(
    lerp(22, 40, chub),
    lerp(-18, -11, chub),
    lerp(23, 35, chub),
    lerp(-8, -5, chub),
    lerp(26, 33, chub),
    lerp(-3, -1, chub),
  );
  ctx.bezierCurveTo(
    lerp(30, 36, chub),
    lerp(0, 1.5, chub),
    lerp(29, 33, chub),
    lerp(3, 4, chub),
    lerp(21, 24, chub),
    lerp(3, 4, chub),
  );
  ctx.lineTo(4, lerp(3, 4, chub));
  ctx.quadraticCurveTo(lerp(-12, -24, chub), lerp(4, 6, chub), lerp(-34, -52, chub), 2);
  ctx.closePath();
  ctx.fill();

  // 2. Expressive tail
  const tailT = easeOutCubic(clamp01((growT - 0.16) / 0.72));
  if (tailT > 0.01) {
    let tPts: Point[];
    let tWidths: number[];
    if (tailStyle === 'hang') {
      tPts = sampleCubic(
        { x: -32, y: -2 },
        { x: -46, y: 26 },
        { x: -28 + 8 * tailSwish, y: 58 },
        { x: -46 + 22 * tailSwish, y: 84 - 3 * tailSwish * tailSwish },
        22,
      );
      tWidths = tPts.map((_, i) => lerp(8.2, 4.3, i / (tPts.length - 1)));
    } else if (tailStyle === 'raised') {
      // Sweep out from the haunch, then curl up above the meadow. The tip
      // travels farther than the bend so a swish stays attached to the body.
      const bend = { x: -102 + 9 * tailSwish, y: -57 };
      tPts = sampleCubic(
        { x: lerp(-32, -50, chub), y: -16 },
        { x: -68, y: -3 },
        { x: bend.x - 2, y: -28 },
        bend, 16,
      );
      const curl = sampleCubic(
        bend, { x: bend.x + 2, y: -82 },
        { x: -76 + 20 * tailSwish, y: -91 },
        { x: -88 + 27 * tailSwish, y: -103 - 4 * tailSwish }, 12,
      );
      tPts.push(...curl.slice(1));
      tWidths = tPts.map((_, i) => lerp(13, 7, i / (tPts.length - 1)));
      // Leave a sliver of paper between the tail and grass that crosses it.
      ctx.save();
      ctx.globalCompositeOperation = 'destination-out';
      drawTaperedStroke(ctx, tPts, tWidths.map((w, i) => w + 6 * Math.min(1, i / 7)), tailT, '#ffffff');
      ctx.restore();
    } else {
      tPts = sampleCubic(
        { x: -32, y: -4 },
        { x: -66, y: 2 },
        { x: -90, y: -16 },
        { x: -78, y: -44 },
        20,
      );
      tWidths = tPts.map((_, i) => lerp(8.5, 4.2, i / (tPts.length - 1)));
    }
    drawTaperedStroke(ctx, tPts, tWidths, tailT, '#ffffff');
  }

  // 3. Woodblock negative-space carved torso contours
  ctx.save();
  ctx.globalCompositeOperation = 'destination-out';
  ctx.strokeStyle = '#000000';
  ctx.lineCap = 'round';

  ctx.lineWidth = lerp(2.8, 3.0, chub);
  ctx.beginPath();
  ctx.moveTo(lerp(-22, -34, chub), lerp(-46, -48, chub));
  ctx.bezierCurveTo(
    lerp(-10, -14, chub),
    -40,
    lerp(-6, -8, chub),
    lerp(-18, -16, chub),
    lerp(-12, -18, chub),
    lerp(1, 2, chub),
  );
  ctx.stroke();

  ctx.lineWidth = lerp(2.1, 2.3, chub);
  ctx.beginPath();
  ctx.moveTo(lerp(12, 18, chub), lerp(-40, -36, chub));
  ctx.quadraticCurveTo(lerp(13, 21, chub), lerp(-20, -18, chub), lerp(12, 17, chub), lerp(2, 3, chub));
  ctx.stroke();
  ctx.restore();

  // 4. Articulated head + ears + whiskers + eye (tilts smoothly upward as lookUp goes 0 -> 1!)
  const headAngle = lerp(0.04, -0.38, lookT);
  const earLift = lookT * 2.5;
  const farEar = earTwitch * earTwitch;
  const cheek = chub * 4.5;
  ctx.save();
  ctx.translate(1, -96);
  ctx.rotate(headAngle);
  ctx.translate(-1, 96);

  ctx.fillStyle = '#ffffff';
  ctx.beginPath();
  ctx.moveTo(-15 - cheek * 0.6, -93);
  ctx.bezierCurveTo(
    -21 - cheek * 0.9,
    -102,
    -21 - cheek * 0.7,
    -116,
    -16 - cheek * 0.3,
    -124,
  );
  ctx.quadraticCurveTo(
    -18 - cheek * 0.2 - 5 * earTwitch, -138 - earLift + earTwitch,
    -12 - cheek * 0.15 - 10 * earTwitch, -146 - earLift + 4 * earTwitch,
  );
  ctx.quadraticCurveTo(-3 - 5 * earTwitch, -137 + 2 * earTwitch, 0, -127);
  ctx.quadraticCurveTo(5, -128, 9, -126);
  ctx.quadraticCurveTo(
    15 + cheek * 0.15 + 3 * farEar, -137 - earLift + farEar,
    21 + cheek * 0.2 + 6 * farEar, -143 - earLift + 3 * farEar,
  );
  ctx.quadraticCurveTo(25 + cheek * 0.3 + 3 * farEar, -133 + farEar, 22 + cheek * 0.4, -120);
  ctx.bezierCurveTo(27 + cheek * 0.8, -114, 30 + cheek * 1.1, -105, 26 + cheek * 0.8, -99);
  ctx.bezierCurveTo(24 + cheek * 0.5, -94, 19 + cheek * 0.4, -90, 14 + cheek * 0.3, -88);
  ctx.quadraticCurveTo(0, -83, -15 - cheek * 0.6, -93);
  ctx.closePath();
  ctx.fill();

  // Three whiskers fan out from each cheek and follow the head tilt.
  const whiskT = easeOutCubic(clamp01((growT - 0.48) / 0.46));
  if (whiskT > 0.02) {
    ctx.strokeStyle = '#ffffff';
    ctx.lineCap = 'round';
    ctx.lineWidth = Math.max(1.65, 1.3 / scale);
    // Lift the rear whiskers clear of the shoulder as the ground cat looks up.
    const whiskLift = lookT * 8;
    const wPairs: [number, number, number, number, number, number][] = [
      [23 + cheek * 0.8, -107, 34, -113, 45, -115],
      [24 + cheek * 0.8, -102, 37, -104, 47, -103],
      [22 + cheek * 0.7, -97, 34, -95, 44, -91],
      [-16 - cheek * 0.6, -107, -30, -113 - whiskLift / 2, -43, -115 - whiskLift],
      [-17 - cheek * 0.6, -102, -32, -104 - whiskLift / 2, -45, -102 - whiskLift],
      [-15 - cheek * 0.6, -97, -29, -95 - whiskLift / 2, -41 - whiskLift, -90 - whiskLift],
    ];
    for (const [x0, y0, x1, y1, x2, y2] of wPairs) {
      const pts = sampleQuadratic({ x: x0, y: y0 }, { x: x1, y: y1 }, { x: x2, y: y2 }, 8);
      const end = Math.max(1, Math.floor((pts.length - 1) * whiskT));
      ctx.beginPath();
      ctx.moveTo(pts[0].x, pts[0].y);
      for (let i = 1; i <= end; i++) ctx.lineTo(pts[i].x, pts[i].y);
      ctx.stroke();
    }
  }

  // Carved inner-ear notch & expressive eye
  ctx.globalCompositeOperation = 'destination-out';
  ctx.strokeStyle = '#000000';
  ctx.lineCap = 'round';

  ctx.lineWidth = 2.4;
  ctx.beginPath();
  ctx.moveTo(15 + cheek * 0.15, -125);
  ctx.lineTo(18 + cheek * 0.2 + 3 * farEar, -134 - earLift * 0.65 + farEar);
  ctx.stroke();

  ctx.lineWidth = 2.3;
  ctx.beginPath();
  const eyeY = lerp(-108, -112, lookT);
  const eyeArc = lerp(-112, -116.5, lookT);
  ctx.moveTo(11 + cheek * 0.2, eyeY);
  ctx.quadraticCurveTo(16 + cheek * 0.2, eyeArc, 20.5 + cheek * 0.2, eyeY);
  ctx.stroke();

  ctx.restore();
  ctx.restore();
}

function drawFoliageCluster(
  ctx: CanvasRenderingContext2D,
  stamp: HTMLCanvasElement,
  cx: number,
  cy: number,
  R: number,
  seed: number,
  growT: number,
) {
  if (growT <= 0.01) return;
  const g = easeOutCubic(clamp01(growT));
  const rand = mulberry32(seed);
  const subCount = 6 + Math.floor(rand() * 4);
  ctx.save();
  ctx.globalCompositeOperation = 'source-over';
  for (let i = 0; i < subCount; i++) {
    const ang = rand() * Math.PI * 2;
    const dist = Math.sqrt(rand()) * R * 0.62;
    const sr = R * (0.48 + rand() * 0.36) * (0.68 + 0.32 * g);
    const sx = cx + Math.cos(ang) * dist * g;
    const sy = cy + Math.sin(ang) * dist * g;
    ctx.globalAlpha = Math.min(1, (0.62 + rand() * 0.34) * g);
    ctx.drawImage(stamp, sx - sr, sy - sr, sr * 2, sr * 2);
  }
  ctx.restore();
}

function initWebGL(canvas: HTMLCanvasElement, ring: boolean) {
  try {
    const options: WebGLContextAttributes = {
      alpha: false,
      antialias: false,
      depth: false,
      stencil: false,
      powerPreference: 'default',
    };
    const gl = (ring && canvas.getContext('webgl2', options)) || canvas.getContext('webgl', options);
    if (!gl) return null;
    // WebGL2 can wrap a non-power-of-two texture, so scrolling can reuse it as a ring.
    const gl2 = typeof WebGL2RenderingContext !== 'undefined' && gl instanceof WebGL2RenderingContext ? gl : null;

    const vsSrc = `
      attribute vec2 aPos;
      varying vec2 vUv;
      void main() {
        vUv = aPos * 0.5 + 0.5;
        gl_Position = vec4(aPos, 0.0, 1.0);
      }
    `;
    const fsSrc = `
      precision highp float;
      varying vec2 vUv;
      uniform sampler2D uInk;
      uniform vec2 uView;
      uniform float uDpr;
      uniform vec2 uPar;
      uniform float uCamX;
      uniform float uScrollY;
      uniform float uRing;
      uniform float uTextAlpha;
      uniform vec4 uReveal;
      uniform vec3 uPaper;
      uniform vec3 uInkCol;
      uniform float uFrameW;

      float h21(vec2 p) {
        p = fract(p * vec2(123.34, 456.21));
        p += dot(p, p + 45.32);
        return fract(p.x * p.y);
      }
      float vn(vec2 p) {
        vec2 i = floor(p), f = fract(p);
        f = f * f * (3.0 - 2.0 * f);
        return mix(
          mix(h21(i), h21(i + vec2(1.0, 0.0)), f.x),
          mix(h21(i + vec2(0.0, 1.0)), h21(i + vec2(1.0, 1.0)), f.x),
          f.y
        );
      }
      float fbm(vec2 p) {
        float s = 0.0, a = 0.5;
        for (int i = 0; i < 4; i++) {
          s += a * vn(p);
          p = mat2(0.8, 0.6, -0.6, 0.8) * p * 2.02;
          a *= 0.5;
        }
        return s;
      }
      float speck(vec2 p, float cell, float prob, float rmin, float rmax, float seed) {
        vec2 g = floor(p / cell);
        if (h21(g + seed) > prob) return 0.0;
        vec2 c = (g + 0.25 + 0.5 * vec2(h21(g + seed + 1.7), h21(g + seed + 3.1))) * cell;
        float r = mix(rmin, rmax, h21(g + seed + 5.3));
        return 1.0 - smoothstep(r - 0.35, r + 0.35, length(p - c));
      }

      void main() {
        vec2 uv = vec2(vUv.x, 1.0 - vUv.y);
        vec2 sp = uv * uView;
        vec2 dp = floor(sp * uDpr);

        // Keep the paper and ink grain anchored to the moving page.
        vec2 spInk = sp + vec2(-uCamX, uScrollY);
        vec2 dpInk = floor(spInk * uDpr);

        vec2 px = 1.0 / uView;
        vec2 warpArt = vec2(vn(spInk * 0.36 + 3.1) - 0.5, vn(spInk * 0.36 + 11.7) - 0.5) * 1.15;
        vec2 warpText = vec2(vn(spInk * 0.85 + 3.1) - 0.5, vn(spInk * 0.85 + 11.7) - 0.5) * 0.46;

        vec2 inkUv = uv + vec2(0.0, uRing);
        vec4 textSample = texture2D(uInk, inkUv + warpText * px);
        float textA = textSample.a;
        float textR = textSample.r / max(textA, 0.001);
        float textG = textSample.g / max(textA, 0.001);
        float isText = smoothstep(0.02, 0.08, textA)
                     * smoothstep(0.45, 0.85, textR)
                     * (1.0 - smoothstep(0.45, 0.85, textG));

        vec4 sampleInk = isText > 0.35 ? textSample : texture2D(uInk, inkUv + warpArt * px);
        float a = sampleInk.a;
        float sampleR = sampleInk.r / max(a, 0.001);
        float sampleB = sampleInk.b / max(a, 0.001);
        float isSolid = smoothstep(0.45, 0.85, sampleR);
        float isLite = isText * (1.0 - smoothstep(0.45, 0.85, sampleB));
        float hasInk = smoothstep(0.01, 0.14, a);

        // Lacy canopy edges for foliage, organic dry-ink for trunk/cats, sharp papery tooth for e-ink text
        float laceEdge = (fbm(spInk * 0.13 + 4.2) - 0.5) * 0.68 + (vn(spInk * 0.42 + 8.1) - 0.5) * 0.36;
        float solidEdge = (fbm(spInk * 0.20 + 4.2) - 0.5) * 0.13;
        float textEdge = (vn(spInk * 1.15 + 4.2) - 0.5) * 0.14;
        float edgeNoise = mix(mix(laceEdge, solidEdge, isSolid), textEdge, isText) * hasInk;

        float holeField = fbm(spInk * 0.056 + 15.3);
        float canopyHoles = (1.0 - isSolid) * smoothstep(0.58, 0.77, holeField) * 0.64;

        float grainEdge = (h21(dpInk + 7.0) - 0.5) * mix(0.12, 0.18, isText) * hasInk;
        float thresh = mix(mix(0.40, 0.44, isSolid), 0.41, isText);
        float halfEdge = mix(0.045, 0.036, isText);
        float cov = smoothstep(thresh - halfEdge, thresh + halfEdge, a + edgeNoise - canopyHoles + grainEdge);

        // Porous 1px ink pinholes & thin-ink mottling (matches tree & cats on every letter!)
        float thin = smoothstep(0.38, 0.78, fbm(spInk * 0.012 + 9.0));
        float sand = h21(dpInk + 3.0);
        float poreRate = mix(0.045 + 0.098 * thin, 0.085 + 0.08 * thin + 0.14 * isLite, isText);
        float pore = step(1.0 - poreRate, sand);
        float pin = speck(spInk, 7.0, 0.030 * (0.7 + 1.8 * thin), 0.28, 0.88, 51.0) * mix(1.0, 0.40, isText);
        cov *= 1.0 - max(pore * mix(0.72, 0.66, isText), pin * 0.84);
        cov *= mix(1.0, 0.75, isLite);

        // Smooth GPU top-to-bottom feathered ink wash for body text below the typing heading
        float revealMask = 1.0;
        if (uReveal.w > 0.5 && sp.y > uReveal.z) {
          revealMask = smoothstep(uReveal.x + uReveal.y, uReveal.x - uReveal.y, sp.y);
        }
        cov *= mix(1.0, uTextAlpha * revealMask, isText);

        // Matte charcoal paper substrate with gentle pointer parallax
        vec2 wb = spInk + uPar;
        vec2 wbp = floor(wb * uDpr);
        float pGrain = (h21(wbp) - 0.5) * 0.052;
        float pMott = (fbm(wb * 0.0045) - 0.5) * 0.036;
        vec3 paper = uPaper * (1.0 + pGrain + pMott);
        paper *= 1.0 - speck(wb, 12.0, 0.024, 0.3, 1.15, 13.0) * 0.24;

        // Rare subtle stray silver flecks on the sheet
        float stray = speck(wb, 21.0, 0.015, 0.25, 0.72, 77.0);

        // Single-tone chalky silver ink with crisp pixel grain
        float iGrain = (h21(dpInk + 19.0) - 0.5) * mix(0.095, 0.115, isText) + (vn(spInk * 1.4 + 5.0) - 0.5) * 0.06;
        vec3 ink = uInkCol * (1.0 + iGrain - thin * 0.035);

        float k = clamp(max(cov, stray * 0.62), 0.0, 1.0);
        vec3 col = mix(paper, ink, k);

        // Physical recessed matte frame bezel ("marco")
        float d = min(min(sp.x, uView.x - sp.x), min(sp.y, uView.y - sp.y));
        float F = uFrameW;
        float inside = smoothstep(F - 0.5, F + 0.5, d);
        vec3 frameCol = uPaper * 0.42;
        frameCol *= 1.0 + (h21(dp + 61.0) - 0.5) * 0.08;
        frameCol += uPaper * 0.24 * (1.0 - smoothstep(0.0, 1.4, abs(d - (F - 1.5))));
        col *= 1.0 - 0.38 * exp(-max(d - F, 0.0) / 6.0) * inside;
        col = mix(frameCol, col, inside);

        gl_FragColor = vec4(col, 1.0);
      }
    `;

    const compile = (type: number, src: string) => {
      const s = gl.createShader(type)!;
      gl.shaderSource(s, src);
      gl.compileShader(s);
      if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) {
        throw new Error(gl.getShaderInfoLog(s) || 'Shader compile failed');
      }
      return s;
    };

    const prog = gl.createProgram()!;
    gl.attachShader(prog, compile(gl.VERTEX_SHADER, vsSrc));
    gl.attachShader(prog, compile(gl.FRAGMENT_SHADER, fsSrc));
    gl.linkProgram(prog);
    if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) throw new Error('Program link failed');
    gl.useProgram(prog);

    const buf = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, buf);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);
    const aPos = gl.getAttribLocation(prog, 'aPos');
    gl.enableVertexAttribArray(aPos);
    gl.vertexAttribPointer(aPos, 2, gl.FLOAT, false, 0, 0);

    const tex = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl2 ? gl.REPEAT : gl.CLAMP_TO_EDGE);

    const locs = {
      uInk: gl.getUniformLocation(prog, 'uInk'),
      uView: gl.getUniformLocation(prog, 'uView'),
      uDpr: gl.getUniformLocation(prog, 'uDpr'),
      uPar: gl.getUniformLocation(prog, 'uPar'),
      uCamX: gl.getUniformLocation(prog, 'uCamX'),
      uScrollY: gl.getUniformLocation(prog, 'uScrollY'),
      uRing: gl.getUniformLocation(prog, 'uRing'),
      uTextAlpha: gl.getUniformLocation(prog, 'uTextAlpha'),
      uReveal: gl.getUniformLocation(prog, 'uReveal'),
      uPaper: gl.getUniformLocation(prog, 'uPaper'),
      uInkCol: gl.getUniformLocation(prog, 'uInkCol'),
      uFrameW: gl.getUniformLocation(prog, 'uFrameW'),
    };
    gl.uniform1i(locs.uInk, 0);
    gl.uniform3fv(locs.uPaper, PAPER_RGB);
    gl.uniform3fv(locs.uInkCol, INK_RGB);

    const maxCanvasHeight = Math.min(
      gl.getParameter(gl.MAX_TEXTURE_SIZE),
      gl.getParameter(gl.MAX_RENDERBUFFER_SIZE),
      gl.getParameter(gl.MAX_VIEWPORT_DIMS)[1],
    );
    return { gl, gl2, prog, tex, locs, maxCanvasHeight };
  } catch {
    return null;
  }
}

export function initEinkScene() {
  const foundCanvas = document.getElementById('eink-scene-canvas') as HTMLCanvasElement | null;
  if (!foundCanvas) return;
  const canvas: HTMLCanvasElement = foundCanvas;
  const sceneEl = canvas.parentElement!;
  const viewportGauge = document.createElement('div');
  viewportGauge.className = 'ink-viewport-gauge';
  sceneEl.append(viewportGauge);

  const introEl = document.querySelector<HTMLElement>('.ink-intro');
  const perchTarget = document.querySelector<HTMLButtonElement>('[data-cat="perch"]');
  const groundTarget = document.querySelector<HTMLButtonElement>('[data-cat="ground"]');
  const introTitleEl = introEl?.querySelector<HTMLElement>('h1') ?? null;
  const introSubEl = introEl?.querySelector<HTMLElement>('p') ?? null;
  const contactEl = document.querySelector<HTMLAnchorElement>('.meadow-contact');
  const branchContentEl = document.querySelector<HTMLElement>('.branch-content');
  const branchPanels = Array.from(branchContentEl?.querySelectorAll<HTMLElement>('[data-branch]') ?? []);
  const githubCalEl = document.querySelector<HTMLElement>('.github-calendar');
  const branchLinks = new Map<
    BranchId,
    {
      el: HTMLAnchorElement;
      labelEl: HTMLElement;
      fullText: string;
      lastLeft: number;
      lastTop: number;
      lastChars: number;
      lastVis: string;
    }
  >();

  for (const id of BRANCH_IDS) {
    const el = document.querySelector<HTMLAnchorElement>(`[data-leaf="${id}"]`);
    if (!el) continue;
    const labelEl = el.querySelector<HTMLElement>('.seed-label') ?? el;
    const fullText = (labelEl.dataset.fullText || labelEl.textContent || '').trim();
    labelEl.dataset.fullText = fullText;
    branchLinks.set(id, {
      el,
      labelEl,
      fullText,
      lastLeft: Number.NaN,
      lastTop: Number.NaN,
      lastChars: -1,
      lastVis: '',
    });
  }

  const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)');
  // Gecko copies these 2D layers into an ink mask before WebGL presents it.
  // Read-optimized backing makes those full-resolution copies cheaper in Firefox.
  const isGecko = navigator.userAgent.includes('Gecko/');
  const layerOptions = isGecko ? { willReadFrequently: true } : undefined;
  // Firefox repaints the iframe's halftone even below the fold as the branch moves.
  const playground = document.querySelector<HTMLElement>('.showcase-media');
  if (isGecko && playground && 'IntersectionObserver' in window) {
    playground.style.filter = 'none';
    const observer = new IntersectionObserver(([entry]) => {
      if (entry.isIntersecting) playground.style.removeProperty('filter');
      else playground.style.filter = 'none';
    }, { rootMargin: '96px 0px' });
    observer.observe(playground);
  }
  const lacyStamp = createLacyStamp(layerOptions);
  const inkCanvas = document.createElement('canvas');
  const foundInkCtx = inkCanvas.getContext('2d', layerOptions);
  if (!foundInkCtx) return;
  const inkCtx: CanvasRenderingContext2D = foundInkCtx;

  // Dedicated offscreen cache for branch typography so camera glides & fades run at 120fps without DOM layout thrashing
  const branchLayerCanvas = document.createElement('canvas');
  const foundBranchLayerCtx = branchLayerCanvas.getContext('2d', layerOptions);
  if (!foundBranchLayerCtx) return;
  const branchLayerCtx: CanvasRenderingContext2D = foundBranchLayerCtx;

  // Cache the landscape underneath the cats so a moving tail or ear can uncover it.
  const sceneCacheCanvas = document.createElement('canvas');
  const foundSceneCacheCtx = sceneCacheCanvas.getContext('2d', layerOptions);
  if (!foundSceneCacheCtx) return;
  const sceneCacheCtx: CanvasRenderingContext2D = foundSceneCacheCtx;

  const meadowCacheCanvas = document.createElement('canvas');
  const foundMeadowCacheCtx = meadowCacheCanvas.getContext('2d', layerOptions);
  if (!foundMeadowCacheCtx) return;
  const meadowCacheCtx: CanvasRenderingContext2D = foundMeadowCacheCtx;
  const soilBands = new Map<number, HTMLCanvasElement>();
  // Uploading part of a large canvas costs as much as the whole canvas, so copy the part out first.
  const patchCanvas = document.createElement('canvas');
  const foundPatchCtx = patchCanvas.getContext('2d', layerOptions);
  if (!foundPatchCtx) return;
  const patchCtx: CanvasRenderingContext2D = foundPatchCtx;

  // Firefox paints these layers in software, too slowly to repaint the whole ink on every scroll frame.
  const webgl = initWebGL(canvas, isGecko);
  if (webgl) {
    // Let WebGL paint the porous e-ink cover text while semantic DOM elements remain interactive
    document.documentElement.classList.add('eink-text-gl');
  }

  const initialPanels = branchPanels.filter(panel => !panel.hidden);
  const initialBranch = initialPanels[0]?.dataset.branch ?? '';
  const initialBranchOpen = Boolean(initialBranch);
  const initialTreeBranch = BRANCH_IDS.find(id => id === initialBranch) ?? null;
  const initialSide = (document.documentElement.dataset.branchSide as 'left' | 'right') || 'right';
  const now0 = performance.now();

  const state = {
    w: window.innerWidth,
    h: window.innerHeight,
    dpr: Math.min(2, window.devicePixelRatio || 1),
    texW: 0,
    texH: 0,
    scenePad: 0,
    meadowStripH: 120,
    sceneCacheDirty: true,
    landscape: null as LandscapeLayout | null,
    loadStart: reducedMotion.matches || initialBranchOpen ? now0 - LOAD_DURATION_MS - 100 : now0,
    branchOpenAt: now0 - 2000,
    branchFadeDelayMs: 0,
    branchFadeDurMs: 210,
    typingActive: false,
    typingRuns: [] as TypingRun[],
    heroBottomY: 0,
    revealStartMs: 140,
    revealDurMs: 480,
    typingTotalMs: 0,
    lastTick: now0,
    selectedBranch: initialBranch,
    routeKey: initialBranchOpen ? location.hash.slice(1) || 'work' : '',
    bloomBranchId: initialTreeBranch,
    bloomProgress: initialTreeBranch ? 1 : 0,
    bloomFrom: initialTreeBranch ? 1 : 0,
    bloomTarget: initialTreeBranch ? 1 : 0,
    bloomStartAt: now0 - 1000,
    bloomDurMs: 480,
    branchSide: initialSide,
    veilSide: (initialBranch === 'contact' ? 'contact' : initialSide) as 'left' | 'right' | 'contact',
    veilAlpha: initialBranchOpen ? 1 : 0,
    veilFrom: initialBranchOpen ? 1 : 0,
    veilTarget: initialBranchOpen ? 1 : 0,
    veilStartAt: now0 - 1000,
    veilDurMs: 360,
    coverUiAlpha: initialBranchOpen ? 0 : 1,
    lastChromeOpStr: '',
    hoveredBranch: null as BranchId | null,
    hoveredBranchEl: null as HTMLElement | null,
    camX: 0,
    camY: 0,
    camTargetX: 0,
    camTargetY: 0,
    openingGlide: null as { x: number; y: number; start: number } | null,
    panX: 0,
    lastScrollY: window.scrollY,
    scrollPad: 0,
    sheetScrollY: 0,
    inkScrollY: null as number | null,
    ringY: 0,
    catsPainted: false,
    panels: initialPanels,
    panelTranslation: '',
    parX: 0,
    parY: 0,
    parTargetX: 0,
    parTargetY: 0,
    branchTextDirty: true,
    dirty: true,
    rafId: 0,
  };

  function getFrameWidth(w: number) {
    return w < 768 ? 10 : Math.min(18, Math.max(12, Math.round(w * 0.012)));
  }

  // Align large cached copies so Firefox can move them without resampling every pixel.
  function cachePosition(value: number) {
    return isGecko ? Math.round(value * state.dpr) / state.dpr : value;
  }

  function getTreeHeight(h: number, frameW: number, isNarrow: boolean) {
    const innerH = h - frameW * 2;
    return isNarrow
      ? Math.min(innerH * 0.84, h - frameW - 108, 780)
      : Math.min(innerH * 0.9, 1080);
  }

  function openTreeOffset(w: number) {
    return w * 0.255 + Math.min(68, w * 0.08);
  }

  function updateCamTarget(animate = true) {
    state.camTargetX = 0;
    state.camTargetY = 0;
    state.panX = 0;
    if (state.selectedBranch === 'contact') {
      // The contact area is beyond the meadow's lower-right edge.
      state.camTargetX = -(state.w < 768 ? state.w * 0.22 : openTreeOffset(state.w));
      state.camTargetY = -Math.min(112, state.h * 0.13);
    } else if (state.selectedBranch) {
      ensureSceneCache();
      const anchor = state.landscape?.anchors[state.selectedBranch as BranchId];
      const side = state.branchSide === 'left' ? 1 : -1;
      state.camTargetX = side * (state.w < 768 ? state.w * 0.24 : openTreeOffset(state.w));
      if (anchor) {
        const rise = state.h * 0.38 - anchor.y;
        state.camTargetY = Math.max(-state.h * 0.09, Math.min(state.h * 0.05, rise * 0.48));
      }
    }
    state.openingGlide = null;
    if (!animate || reducedMotion.matches) {
      state.camX = state.camTargetX;
      state.camY = state.camTargetY;
      state.lastScrollY = window.scrollY;
    } else if (isGecko && state.selectedBranch &&
      (state.camX !== state.camTargetX || state.camY !== state.camTargetY)) {
      state.openingGlide = { x: state.camX, y: state.camY, start: performance.now() };
    }
  }

  function requestDraw() {
    state.inkScrollY = null;
    requestScrollDraw();
  }

  // A pure scroll keeps the ink texture, so the next frame paints only the uncovered rows.
  function requestScrollDraw() {
    state.dirty = true;
    if (!state.rafId) {
      state.lastTick = performance.now();
      state.rafId = requestAnimationFrame(tick);
    }
  }

  function requestBranchRedraw() {
    state.branchTextDirty = true;
    requestDraw();
  }

  function syncSize() {
    const w = Math.max(320, window.innerWidth);
    const mobileReading = w < 768 && webgl && state.selectedBranch && state.selectedBranch !== 'contact';
    const settled = !state.typingActive && Math.abs(state.camX - state.camTargetX) < 1 &&
      Math.abs(state.camY - state.camTargetY) < 1;
    const useSheet = mobileReading && (state.scrollPad > 0 || window.scrollY > 0 || settled);
    // The small viewport is stable while Safari moves its toolbar. The extra ink
    // above and below the viewport covers the larger visible area during a swipe.
    const h = Math.max(420, (useSheet && viewportGauge.offsetHeight) || window.innerHeight);
    // A fast iOS fling can move nearly a screen between main-thread scroll events.
    const scrollPad = useSheet ? Math.ceil(h * 1.15) : 0;
    const sheetHeight = h + 2 * scrollPad;
    const dpr = Math.min(2, window.devicePixelRatio || 1, webgl && scrollPad ? webgl.maxCanvasHeight / sheetHeight : Infinity);
    const targetW = Math.round(w * dpr);
    const targetH = Math.round(sheetHeight * dpr);

    if (
      w !== state.w ||
      h !== state.h ||
      scrollPad !== state.scrollPad ||
      dpr !== state.dpr ||
      canvas.width !== targetW ||
      canvas.height !== targetH ||
      branchLayerCanvas.width !== targetW ||
      branchLayerCanvas.height !== targetH
    ) {
      const frameW = getFrameWidth(w);
      const isNarrow = w < 768;
      const sy = getTreeHeight(h, frameW, isNarrow) / 366;
      const bladeScale = Math.max(0.95, Math.min(1.65, sy));

      document.documentElement.style.setProperty('--eink-bezel', `${frameW}px`);

      const viewportChanged = w !== state.w || h !== state.h || dpr !== state.dpr || !state.landscape;
      state.scrollPad = scrollPad;
      document.documentElement.classList.toggle('ink-reading-sheet', scrollPad > 0);
      if (scrollPad) sceneEl.style.setProperty('--ink-sheet-height', `${h + 2 * scrollPad}px`);
      else {
        sceneEl.style.removeProperty('--ink-sheet-height');
        sceneEl.style.removeProperty('--ink-sheet-top');
      }
      state.w = w;
      state.h = h;
      state.dpr = dpr;
      state.scenePad = Math.ceil(openTreeOffset(w) + Math.min(40, w * 0.035) + 10);
      state.meadowStripH = Math.ceil(96 * bladeScale);
      soilBands.clear();

      canvas.width = targetW;
      canvas.height = targetH;
      inkCanvas.width = targetW;
      inkCanvas.height = targetH;
      branchLayerCanvas.width = targetW;
      branchLayerCanvas.height = targetH;
      sceneCacheCanvas.width = Math.round((w + state.scenePad * 2) * dpr);
      sceneCacheCanvas.height = Math.round(h * dpr);
      meadowCacheCanvas.width = sceneCacheCanvas.width;
      meadowCacheCanvas.height = Math.round(state.meadowStripH * dpr);

      state.sceneCacheDirty = true;
      state.texW = 0;
      state.texH = 0;
      state.inkScrollY = null;
      if (viewportChanged) updateCamTarget(false);
      state.branchTextDirty = true;
      state.dirty = true;
    }
  }

  function drawLandscape(
    ctx: CanvasRenderingContext2D,
    progress: number,
    camX: number,
  ): LandscapeLayout {
    const { w, h } = state;
    const isNarrow = w < 768;
    const frameW = getFrameWidth(w);
    const baseY = h - frameW - 3;
    const cx = w * 0.5 + camX;

    // Proportional scaling for a grand, wide, full-crowned Kindle-style storybook tree
    const treeH = getTreeHeight(h, frameW, isNarrow);
    const sy = treeH / 366;
    const sx = isNarrow ? Math.min(sy * 0.86, (w - frameW * 2) / 380) : Math.min(sy * 0.88, w / 760);
    const spread = isNarrow ? 0.8 : 1.18;
    const canopyScale = Math.min(sx * (isNarrow ? 0.96 : 1.24), (sx + sy) * 0.58);
    const catScaleBase = Math.min(sy * 0.88, sx * 1.06);

    // Bottom cat sits left of trunk on narrow phones (clear of contact details), right under the overhanging bough on desktop
    const cat2X = isNarrow ? cx - 50 * sx : cx + 62 * sx;

    // Choreographed 3-beat load story:
    //   Beat 1 (0.00 -> 0.19): Bottom cat + local grass tuft appear first
    //   Beat 2 (0.24 -> 0.41): Cat tilts head & ears upward toward the sky
    //   Beat 3 (0.33 -> 1.00): Meadow spreads, sturdy gnarled tree & spreading boughs grow, canopy/perched cat/twigs bloom
    const catGrassT = clamp01(progress / 0.16);
    const meadowT = clamp01((progress - 0.33) / 0.34);

    // 1. Panoramic meadow & wildflower stalks along the bottom bezel (pans smoothly with camX)
    drawMeadow(ctx, w, baseY, meadowT, sy, camX, cat2X, catGrassT);

    // 2. Thick, sturdy, gently curving storybook trunk rising to the primary crown fork (~48% of treeH)
    const trunkT = easeOutCubic(clamp01((progress - 0.35) / 0.25));
    const trunkPts = sampleCubic(
      { x: cx + 2 * sx, y: baseY + 6 },
      { x: cx - 8 * sx, y: baseY - treeH * 0.16 },
      { x: cx + 7 * sx, y: baseY - treeH * 0.33 },
      { x: cx - 1 * sx, y: baseY - treeH * 0.48 },
      24,
    );
    const trunkW = trunkPts.map((_, i) => {
      const u = i / (trunkPts.length - 1);
      const flare = Math.pow(1 - u, 2.8) * 14.5 * sx;
      const forkSwell = Math.pow(u, 3.0) * 3.8 * sx;
      return lerp(20.5 * sx, 14.5 * sx, u) + flare + forkSwell;
    });
    const atTrunk = (u: number): Point => {
      const idx = Math.min(trunkPts.length - 1, Math.max(0, Math.round(u * (trunkPts.length - 1))));
      return trunkPts[idx];
    };
    const forkPt = atTrunk(0.94);
    const ptInCrown = (ox: number, yFrac: number): Point => ({
      x: cx + ox * sx * spread,
      y: baseY - treeH * yFrac,
    });

    // 3. Big, lush, billowy Kindle-style spreading canopy (back/outer lacy crown clusters)
    const backClusters = [
      // Lower-left sheltering bough overhang
      { ox: -104, yf: 0.58, r: 32, t0: 0.55, seed: 201 },
      { ox: -74, yf: 0.54, r: 35, t0: 0.53, seed: 202 },
      { ox: -42, yf: 0.59, r: 32, t0: 0.51, seed: 203 },
      // Lower-right sheltering overhang (arching gently over Cat #2!)
      { ox: 46, yf: 0.55, r: 32, t0: 0.51, seed: 204 },
      { ox: 80, yf: 0.53, r: 35, t0: 0.54, seed: 205 },
      { ox: 108, yf: 0.58, r: 32, t0: 0.56, seed: 206 },
      // Broad billowy mid-crown (lush volume with organic sky peekaboo pockets)
      { ox: -108, yf: 0.70, r: 34, t0: 0.58, seed: 207 },
      { ox: -74, yf: 0.71, r: 38, t0: 0.56, seed: 208 },
      { ox: -36, yf: 0.73, r: 37, t0: 0.54, seed: 209 },
      { ox: 4, yf: 0.70, r: 36, t0: 0.54, seed: 210 },
      { ox: 46, yf: 0.72, r: 38, t0: 0.56, seed: 211 },
      { ox: 86, yf: 0.70, r: 36, t0: 0.58, seed: 212 },
      { ox: 112, yf: 0.68, r: 31, t0: 0.6, seed: 213 },
      // Rounded upper canopy dome
      { ox: -78, yf: 0.83, r: 34, t0: 0.61, seed: 214 },
      { ox: -42, yf: 0.86, r: 37, t0: 0.62, seed: 215 },
      { ox: -4, yf: 0.87, r: 38, t0: 0.62, seed: 216 },
      { ox: 36, yf: 0.85, r: 37, t0: 0.62, seed: 217 },
      { ox: 74, yf: 0.81, r: 34, t0: 0.61, seed: 218 },
      // Full, soft crown crest
      { ox: -40, yf: 0.95, r: 28, t0: 0.65, seed: 219 },
      { ox: -4, yf: 0.98, r: 32, t0: 0.66, seed: 220 },
      { ox: 34, yf: 0.95, r: 28, t0: 0.65, seed: 221 },
    ];
    for (const cl of backClusters) {
      const p = ptInCrown(cl.ox, cl.yf);
      const cg = clamp01((progress - cl.t0) / 0.17);
      drawFoliageCluster(ctx, lacyStamp, p.x, p.y, cl.r * canopyScale, cl.seed, cg);
    }

    // 4. Solid stout trunk + wide flared surface roots
    drawTaperedStroke(ctx, trunkPts, trunkW, trunkT, '#ffffff');
    if (trunkT > 0.1) {
      const rootT = easeOutCubic(clamp01((trunkT - 0.08) / 0.45));
      const rootL = sampleQuadratic(
        { x: cx - 5 * sx, y: baseY - 16 * sy },
        { x: cx - 18 * sx, y: baseY + 1 },
        { x: cx - 36 * sx, y: baseY + 6 },
        8,
      );
      const rootR = sampleQuadratic(
        { x: cx + 9 * sx, y: baseY - 14 * sy },
        { x: cx + 22 * sx, y: baseY + 1 },
        { x: cx + 36 * sx, y: baseY + 6 },
        8,
      );
      drawTaperedStroke(
        ctx,
        rootL,
        rootL.map((_, i) => lerp(10.5 * sx, 2.4 * sx, i / (rootL.length - 1))),
        rootT,
        '#ffffff',
      );
      drawTaperedStroke(
        ctx,
        rootR,
        rootR.map((_, i) => lerp(9.8 * sx, 2.2 * sx, i / (rootR.length - 1))),
        rootT,
        '#ffffff',
      );
    }

    // 5. Sturdy Kindle-style spreading primary boughs & secondary forks weaving into the canopy
    const boughSpecs: {
      pts: Point[];
      w0: number;
      w1: number;
      t0: number;
      dur: number;
    }[] = [
      // Main left ascending bough
      {
        pts: sampleCubic(
          forkPt,
          ptInCrown(-26, 0.55),
          ptInCrown(-58, 0.64),
          ptInCrown(-86, 0.76),
          16,
        ),
        w0: 11.4 * sx,
        w1: 3.0 * sx,
        t0: 0.46,
        dur: 0.17,
      },
      // Left outer drooping sub-fork
      {
        pts: sampleQuadratic(ptInCrown(-48, 0.62), ptInCrown(-78, 0.61), ptInCrown(-102, 0.63), 10),
        w0: 6.2 * sx,
        w1: 1.8 * sx,
        t0: 0.54,
        dur: 0.14,
      },
      // Left upper dome sub-fork
      {
        pts: sampleQuadratic(ptInCrown(-34, 0.59), ptInCrown(-46, 0.74), ptInCrown(-44, 0.87), 10),
        w0: 6.6 * sx,
        w1: 2.0 * sx,
        t0: 0.54,
        dur: 0.15,
      },
      // Central sinuous crown bough
      {
        pts: sampleCubic(
          forkPt,
          ptInCrown(8, 0.59),
          ptInCrown(-12, 0.73),
          ptInCrown(-4, 0.88),
          16,
        ),
        w0: 9.8 * sx,
        w1: 2.6 * sx,
        t0: 0.48,
        dur: 0.17,
      },
      // Central crown right split
      {
        pts: sampleQuadratic(ptInCrown(-4, 0.72), ptInCrown(12, 0.81), ptInCrown(28, 0.90), 10),
        w0: 5.4 * sx,
        w1: 1.7 * sx,
        t0: 0.56,
        dur: 0.14,
      },
      // Main right sweeping bough (classic Kindle counterbalance overhanging Cat #2)
      {
        pts: sampleCubic(
          forkPt,
          ptInCrown(30, 0.53),
          ptInCrown(66, 0.60),
          ptInCrown(96, 0.70),
          16,
        ),
        w0: 11.8 * sx,
        w1: 2.9 * sx,
        t0: 0.46,
        dur: 0.18,
      },
      // Right overhanging lower sub-bough
      {
        pts: sampleQuadratic(ptInCrown(48, 0.57), ptInCrown(80, 0.56), ptInCrown(106, 0.58), 10),
        w0: 6.4 * sx,
        w1: 1.9 * sx,
        t0: 0.55,
        dur: 0.14,
      },
      // Right ascending dome sub-bough
      {
        pts: sampleQuadratic(ptInCrown(36, 0.56), ptInCrown(50, 0.70), ptInCrown(58, 0.85), 10),
        w0: 6.8 * sx,
        w1: 2.0 * sx,
        t0: 0.54,
        dur: 0.15,
      },
    ];
    for (const b of boughSpecs) {
      const bt = easeOutCubic(clamp01((progress - b.t0) / b.dur));
      const ws = b.pts.map((_, i) => lerp(b.w0, b.w1, Math.pow(i / (b.pts.length - 1), 0.85)));
      drawTaperedStroke(ctx, b.pts, ws, bt, '#ffffff');
    }

    // 6. Gracefully arched lower-left bough for Cat #1
    const perchRoot = atTrunk(0.68);
    const perchSpanX = (isNarrow ? 80 : 114) * sx;
    const perchRiseY = (isNarrow ? 22 : 28) * sy;
    const perchEnd: Point = { x: perchRoot.x - perchSpanX, y: perchRoot.y - perchRiseY };
    const perchPts = sampleCubic(
      perchRoot,
      { x: perchRoot.x - perchSpanX * 0.36, y: perchRoot.y - 2 * sy },
      { x: perchRoot.x - perchSpanX * 0.7, y: perchRoot.y - perchRiseY * 0.53 },
      perchEnd,
      18,
    );
    const perchW = perchPts.map((_, i) => lerp(9.2 * sx, 2.2 * sx, i / (perchPts.length - 1)));
    const perchT = easeOutCubic(clamp01((progress - 0.45) / 0.17));
    drawTaperedStroke(ctx, perchPts, perchW, perchT, '#ffffff');

    if (perchT > 0.72) {
      const tipG = easeOutCubic((perchT - 0.72) / 0.28);
      drawLeaf(ctx, perchEnd.x, perchEnd.y, -2.55, 11 * sx, 3.6 * sx, tipG);
      drawLeaf(ctx, perchPts[15].x, perchPts[15].y, -1.85, 9 * sx, 3.0 * sx, tipG);
    }

    // Foreground lacy leaf puffs tucking over branch tips so boughs disappear naturally into the leaves
    const frontClusters = [
      { ox: -88, yf: 0.66, r: 26, t0: 0.61, seed: 231 },
      { ox: -54, yf: 0.79, r: 28, t0: 0.63, seed: 232 },
      { ox: -14, yf: 0.82, r: 29, t0: 0.64, seed: 233 },
      { ox: 26, yf: 0.80, r: 29, t0: 0.63, seed: 234 },
      { ox: 66, yf: 0.75, r: 28, t0: 0.62, seed: 235 },
      { ox: 92, yf: 0.63, r: 25, t0: 0.61, seed: 236 },
    ];
    for (const cl of frontClusters) {
      const p = ptInCrown(cl.ox, cl.yf);
      const cg = clamp01((progress - cl.t0) / 0.16);
      drawFoliageCluster(ctx, lacyStamp, p.x, p.y, cl.r * canopyScale, cl.seed, cg);
    }

    // Overlap the outside dab of existing clouds of foliage. The offsets are
    // measured in each cloud's own radius so the join also holds on narrow screens.
    const coverBlotches = [
      { id: 'work', side: 'left', parentSeed: 214, edge: 1.07, labelSpace: 60 },
      { id: 'projects', side: 'right', parentSeed: 218, edge: 0.79, labelSpace: 92 },
      { id: 'writing', side: 'right', parentSeed: 213, edge: 0.56, labelSpace: 57 },
      { id: 'library', side: 'left', parentSeed: 207, edge: 0.89, labelSpace: 74 },
      { id: 'about', side: 'right', parentSeed: 206, edge: 1.07, labelSpace: 68 },
      { id: 'homepages', side: 'left', parentSeed: 201, edge: 0.92, labelSpace: 82 },
    ] as const;

    const anchors = {} as Record<BranchId, BranchAnchor>;
    for (const [i, blotch] of coverBlotches.entries()) {
      const dir = blotch.side === 'left' ? -1 : 1;
      const parent = backClusters.find(cl => cl.seed === blotch.parentSeed)!;
      const center = ptInCrown(parent.ox, parent.yf);
      const radius = Math.max(5, Math.min(9, 6 * canopyScale));
      const x = center.x + dir * (parent.r * canopyScale * blotch.edge - radius * 0.12);
      const y = center.y;
      const start = 0.7 + i * 0.02;
      const grow = clamp01((progress - start) / 0.12);
      const size = state.hoveredBranch === blotch.id ? radius * 1.2 : radius;
      const seed = 450 + i * 16;
      drawFoliageCluster(ctx, lacyStamp, x, y, size, seed, grow);
      // Two overlapping dabs give the exposed edge a soft, uneven tip.
      drawFoliageCluster(ctx, lacyStamp, x + dir * size * 0.48, y - size * 0.24, size * 0.7, seed + 1, grow);
      const labelX = x + dir * (radius + 5);
      anchors[blotch.id] = {
        leafBase: { x, y },
        x: dir > 0 ? Math.min(labelX, camX + w - frameW - blotch.labelSpace)
          : Math.max(labelX, camX + frameW + blotch.labelSpace),
        y,
        side: blotch.side,
        labelReveal: clamp01((progress - start - 0.06) / 0.11),
      };
    }

    return {
      anchors,
      perch: { x: perchPts[10].x - 1.5 * sx, y: perchPts[10].y - 0.75 * sy, scale: 0.34 * catScaleBase },
      ground: { x: cat2X, y: baseY - 2, scale: (isNarrow ? 0.37 : 0.39) * catScaleBase, flip: !isNarrow },
    };
  }

  function positionCatTarget(
    target: HTMLButtonElement | null,
    x: number, y: number, width: number, height: number, revealed: boolean,
  ) {
    if (!target) return;
    const sx = window.innerWidth / state.w;
    const sy = window.innerHeight / state.h;
    const w = Math.max(44, width * sx);
    const h = Math.max(44, height * sy);
    const left = Math.round(x * sx - w / 2);
    const top = Math.round(y * sy - h / 2);
    const behindReadingPanel = state.w < 768 && state.selectedBranch && state.selectedBranch !== 'contact';
    const hidden = !revealed || reducedMotion.matches || Boolean(behindReadingPanel) ||
      left + w <= 0 || top + h <= 0 || left >= window.innerWidth || top >= window.innerHeight;
    if (target.hidden !== hidden) target.hidden = hidden;
    if (hidden) return;
    const style = target.style;
    const transform = `translate(${left}px, ${top}px)`;
    if (style.transform !== transform) style.transform = transform;
    const targetWidth = `${Math.ceil(w)}px`;
    const targetHeight = `${Math.ceil(h)}px`;
    if (style.width !== targetWidth) style.width = targetWidth;
    if (style.height !== targetHeight) style.height = targetHeight;
  }

  function drawCats(
    ctx: CanvasRenderingContext2D,
    { perch, ground }: LandscapeLayout,
    progress: number,
    pose: ReturnType<typeof catPose>,
  ) {
    drawSeatedCat(ctx, perch.x, perch.y, perch.scale, clamp01((progress - 0.57) / 0.2), {
      tailStyle: 'hang', tailSwish: pose.perchSwish,
    });
    drawSeatedCat(ctx, ground.x, ground.y, ground.scale, clamp01(progress / 0.19), {
      tailStyle: 'raised', chubby: 0.42, flip: ground.flip, earTwitch: pose.earTwitch, tailSwish: pose.groundSwish,
      lookUp: easeInOutCubic(clamp01((progress - 0.24) / 0.17)),
    });
    // The mature tree is painted in world coordinates with the camera transform.
    const { e, f } = ctx.getTransform();
    const dx = e / state.dpr;
    const dy = f / state.dpr;
    positionCatTarget(perchTarget, perch.x + dx - 15 * perch.scale, perch.y + dy - 32 * perch.scale,
      105 * perch.scale, 238 * perch.scale, progress >= 0.77);
    positionCatTarget(groundTarget, ground.x + dx + (ground.flip ? 40 : -40) * ground.scale, ground.y + dy - 70 * ground.scale,
      165 * ground.scale, 166 * ground.scale, progress >= 0.19);
  }

  function drawActiveBloomingBranch(ctx: CanvasRenderingContext2D, anchor: BranchAnchor, growT: number, id: BranchId) {
    const dir = anchor.side === 'left' ? -1 : 1;
    const { x, y } = anchor.leafBase;
    const { w } = state;
    const scale = Math.max(0.76, Math.min(1.28, w / 930));
    const radius = 21 * scale;
    // Keep the spray on the tree's side of the reading column as the camera pans.
    const sheetWidth = Math.min(w * 0.46, 640);
    const gutter = getFrameWidth(w) + Math.max(24, Math.min(56, w * 0.038));
    const finalX = x - state.camX - dir * openTreeOffset(w);
    const available = (dir > 0 ? w - finalX : finalX) - gutter - sheetWidth;
    const reach = w < 768 ? 39 * scale : Math.max(0, Math.min(62 * scale, available - radius - 16));
    const rise = 36 * scale + (62 * scale - reach) * 0.45;
    const seed = 500 + BRANCH_IDS.indexOf(id) * 16;
    // Build a single spray from overlapping, staggered impressions of the canopy brush.
    const lobes = [
      { out: 0.03, up: 0.04, r: 0.62 },
      { out: 0.25, up: 0.24, r: 0.89 },
      { out: 0.43, up: 0.56, r: 1.04 },
      { out: 0.67, up: 0.46, r: 0.91 },
      { out: 0.84, up: 0.82, r: 1.00 },
      { out: 1.00, up: 1.00, r: 0.65 },
    ];
    for (const [i, lobe] of lobes.entries()) {
      const t = easeOutCubic(clamp01((growT - i * 0.1) / 0.5));
      const px = x + dir * reach * lobe.out;
      const py = y - rise * lobe.up;
      const size = radius * lobe.r * t;
      drawFoliageCluster(ctx, lacyStamp, px, py, size, seed + i, t);
      if (t <= 0) continue;
      // Break the edge with a few uneven ink dabs, like the rest of the foliage.
      const random = mulberry32(seed + i + 31);
      for (let j = 0; j < 7; j++) {
        const angle = random() * Math.PI * 2;
        const offset = size * (0.74 + random() * 0.26);
        const dab = size * (0.10 + random() * 0.14);
        const tx = px + Math.cos(angle) * offset;
        const ty = py + Math.sin(angle) * offset;
        ctx.drawImage(lacyStamp, tx - dab, ty - dab, dab * 2, dab * 2);
      }
    }
  }

  function ensureSceneCache() {
    if (!state.sceneCacheDirty && state.landscape) return;
    const { w, h, dpr, scenePad, meadowStripH } = state;
    const frameW = getFrameWidth(w);
    const baseY = h - frameW - 3;
    const isNarrow = w < 768;
    const sy = getTreeHeight(h, frameW, isNarrow) / 366;

    // 1. Cache the grown tree, twigs and meadow at camX = 0.
    sceneCacheCtx.setTransform(1, 0, 0, 1, 0, 0);
    sceneCacheCtx.clearRect(0, 0, sceneCacheCanvas.width, sceneCacheCanvas.height);
    sceneCacheCtx.setTransform(dpr, 0, 0, dpr, scenePad * dpr, 0);
    state.landscape = drawLandscape(sceneCacheCtx, 1, 0);

    // 2. Cache the foreground meadow strip alone so open reading columns blit it in 1 drawImage call
    meadowCacheCtx.setTransform(1, 0, 0, 1, 0, 0);
    meadowCacheCtx.clearRect(0, 0, meadowCacheCanvas.width, meadowCacheCanvas.height);
    meadowCacheCtx.setTransform(dpr, 0, 0, dpr, scenePad * dpr, -(baseY - meadowStripH + 8) * dpr);
    drawMeadow(meadowCacheCtx, w, baseY, 1, sy, 0, 0, 0);

    state.sceneCacheDirty = false;
  }

  function clearGrassBehindText(groundY: number) {
    const top = groundY - state.meadowStripH;
    const bottom = groundY + 10;
    const range = document.createRange();
    inkCtx.save();
    inkCtx.beginPath();
    inkCtx.rect(0, top, state.w, bottom - top);
    inkCtx.clip();
    inkCtx.globalCompositeOperation = 'destination-out';
    inkCtx.fillStyle = `rgba(0,0,0,${state.veilAlpha})`;
    // Keep the chart legible without letting its offscreen days erase the meadow beside it.
    const chart = githubCalEl?.getBoundingClientRect();
    if (chart && chart.bottom >= top && chart.top <= bottom) {
      inkCtx.fillRect(chart.left, chart.top, chart.width, chart.height);
    }
    for (const panel of state.panels) {
      const bounds = panel.getBoundingClientRect();
      if (bounds.bottom < top || bounds.top > bottom) continue;
      const walker = document.createTreeWalker(panel, NodeFilter.SHOW_TEXT);
      let node: Node | null;
      while ((node = walker.nextNode())) {
        const parent = node.parentElement;
        if (!node.textContent?.trim() || !parent || parent.closest('.photo-print, .sr-only, .github-calendar')) continue;
        const block = parent.getBoundingClientRect();
        if (!block.width || block.bottom < top || block.top > bottom) continue;
        range.selectNodeContents(node);
        const copy = range.getBoundingClientRect();
        if (copy.bottom >= top && copy.top <= bottom) {
          inkCtx.fillRect(copy.left - 5, copy.top - 4, copy.width + 10, copy.height + 8);
        }
      }
    }
    inkCtx.restore();
  }

  function drawUnderground(groundY: number) {
    const bandHeight = 384;
    const width = state.w + 2 * state.scenePad;
    const scale = Math.min(1.5, state.dpr);
    const rootScale = Math.min(1.5, state.w / 660, state.h / 540);
    const first = Math.max(0, Math.floor((-state.scrollPad - groundY) / bandHeight));
    const last = Math.ceil((state.h + state.scrollPad - groundY) / bandHeight) - 1;

    // Keep only the visible slice of earth in memory, even in a long article.
    for (const index of soilBands.keys()) {
      if (index < first - 1 || index > last + 1) soilBands.delete(index);
    }
    for (let index = first; index <= last; index++) {
      let band = soilBands.get(index);
      if (!band) {
        band = document.createElement('canvas');
        band.width = Math.ceil(width * scale);
        band.height = bandHeight * scale;
        const ctx = band.getContext('2d', layerOptions);
        if (!ctx) return;
        ctx.scale(scale, scale);
        drawSoilBand(ctx, width, bandHeight, index);
        if (index * bandHeight < 360 * rootScale) {
          drawTreeRoots(ctx, width / 2, -index * bandHeight, rootScale);
        }
        soilBands.set(index, band);
      }
      inkCtx.drawImage(band, state.camX - state.scenePad, groundY + index * bandHeight, width, bandHeight);
    }

    const [firstPanel] = state.panels;
    if (!firstPanel || state.veilAlpha < 0.01) return;
    const { left, right, top } = firstPanel.getBoundingClientRect();
    const bottom = state.panels[state.panels.length - 1].getBoundingClientRect().bottom;
    const feather = Math.min(32, state.w * 0.048);
    const mask = inkCtx.createLinearGradient(left - feather, 0, right + feather, 0);
    const fade = feather / (right - left + 2 * feather);
    const opacity = `rgba(0,0,0,${state.veilAlpha * 0.97})`;
    mask.addColorStop(0, 'transparent');
    mask.addColorStop(fade, opacity);
    mask.addColorStop(1 - fade, opacity);
    mask.addColorStop(1, 'transparent');
    inkCtx.save();
    inkCtx.globalCompositeOperation = 'destination-out';
    inkCtx.fillStyle = mask;
    inkCtx.fillRect(left - feather, top - feather, right - left + 2 * feather, bottom - top + 2 * feather);
    inkCtx.restore();
  }

  function presentFrame(
    textAlpha: number,
    scrollY: number,
    revealFrontY = 0,
    revealFeather = 75,
    revealMinY = 0,
    revealActive = false,
    areas: Rect[] | null = null,
  ) {
    const frameW = getFrameWidth(state.w);
    if (webgl) {
      const { gl, prog, tex, locs } = webgl;
      gl.viewport(0, 0, canvas.width, canvas.height);
      gl.useProgram(prog);
      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(gl.TEXTURE_2D, tex);
      if (state.texW !== inkCanvas.width || state.texH !== inkCanvas.height) {
        gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, inkCanvas);
        state.texW = inkCanvas.width;
        state.texH = inkCanvas.height;
        state.ringY = scrollY;
      } else if (areas && webgl.gl2) {
        // The texture wraps vertically. Copy the repainted areas to where the page puts them.
        const gl2 = webgl.gl2;
        const rows = inkCanvas.height;
        for (const area of areas) {
          const [left, top, right, bottom] = area.map(value => Math.round(value * state.dpr));
          const width = right - left;
          const count = bottom - top;
          const offset = top + Math.round((scrollY - state.ringY) * state.dpr);
          if (patchCanvas.width !== width || patchCanvas.height !== count) {
            patchCanvas.width = width;
            patchCanvas.height = count;
          } else {
            patchCtx.clearRect(0, 0, width, count);
          }
          patchCtx.drawImage(inkCanvas, left, top, width, count, 0, 0, width, count);
          for (let done = 0; done < count;) {
            const at = (((offset + done) % rows) + rows) % rows;
            const n = Math.min(count - done, rows - at);
            gl2.pixelStorei(gl2.UNPACK_SKIP_ROWS, done);
            gl2.texSubImage2D(gl2.TEXTURE_2D, 0, left, at, width, n, gl2.RGBA, gl2.UNSIGNED_BYTE, patchCanvas);
            done += n;
          }
        }
        gl2.pixelStorei(gl2.UNPACK_SKIP_ROWS, 0);
      } else {
        gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, gl.RGBA, gl.UNSIGNED_BYTE, inkCanvas);
        state.ringY = scrollY;
      }
      gl.uniform2f(locs.uView, state.w, state.h + 2 * state.scrollPad);
      gl.uniform1f(locs.uDpr, state.dpr);
      gl.uniform2f(
        locs.uPar,
        Math.round(state.parX * state.dpr) / state.dpr,
        Math.round(state.parY * state.dpr) / state.dpr,
      );
      gl.uniform1f(locs.uCamX, state.camX);
      gl.uniform1f(locs.uScrollY, scrollY - state.scrollPad);
      gl.uniform1f(locs.uRing, (scrollY - state.ringY) / state.h);
      gl.uniform1f(locs.uTextAlpha, clamp01(textAlpha));
      gl.uniform4f(locs.uReveal, revealFrontY + state.scrollPad, revealFeather, revealMinY + state.scrollPad, revealActive ? 1.0 : 0.0);
      gl.uniform1f(locs.uFrameW, frameW);
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    } else {
      const ctx2d = canvas.getContext('2d');
      if (!ctx2d) return;
      ctx2d.setTransform(1, 0, 0, 1, 0, 0);
      ctx2d.fillStyle = '#2a282c';
      ctx2d.fillRect(0, 0, canvas.width, canvas.height);
      ctx2d.save();
      ctx2d.globalAlpha = 0.85;
      ctx2d.drawImage(inkCanvas, 0, 0);
      ctx2d.restore();
      ctx2d.strokeStyle = '#141316';
      ctx2d.lineWidth = frameW * 2 * state.dpr;
      ctx2d.strokeRect(0, 0, canvas.width, canvas.height);
    }
  }

  function drawHandUnderline(
    ctx: CanvasRenderingContext2D,
    x0: number,
    y0: number,
    width: number,
    seed: number,
  ) {
    const steps = Math.max(8, Math.round(width / 7));
    const rand = mulberry32(seed);
    const pts: Point[] = [];
    const widths: number[] = [];
    for (let i = 0; i <= steps; i++) {
      const u = i / steps;
      const wobble = (rand() - 0.5) * 1.15 + Math.sin(u * Math.PI * 2.5) * 0.45;
      pts.push({ x: x0 + u * width, y: y0 + wobble });
      widths.push(1.15 + Math.sin(u * Math.PI) * 0.55);
    }
    drawTaperedStroke(ctx, pts, widths, 1, '#ff5aff');
  }

  function renderCoverTextToInk(
    anchors: Record<BranchId, BranchAnchor>,
    rawP: number,
    chromeOp: number,
    coverAlpha: number,
  ) {
    if (!webgl || coverAlpha <= 0.01) return;
    const ctx = inkCtx;
    ctx.save();
    ctx.textBaseline = 'middle';
    ctx.lineJoin = 'round';

    // 1. Branch labels painted directly into the e-ink shader buffer (matching natochi.cv!)
    for (const id of BRANCH_IDS) {
      const entry = branchLinks.get(id);
      const a = anchors[id];
      if (!entry || !a) continue;
      const typed = entry.labelEl.textContent || '';
      if (!typed) continue;

      const cs = getComputedStyle(entry.el);
      const fontSize = parseFloat(cs.fontSize) || 14;
      const padLeft = parseFloat(cs.paddingLeft) || 5;
      const padRight = parseFloat(cs.paddingRight) || 5;
      const isRightAligned = a.side === 'left';
      const tx = isRightAligned ? Math.round(a.x) - padRight : Math.round(a.x) + padLeft;
      const ty = Math.round(a.y) + 0.5;
      const weight = state.hoveredBranch === id ? '600' : cs.fontWeight || '500';

      ctx.font = `${weight} ${fontSize}px ${cs.fontFamily}`;
      ctx.textAlign = isRightAligned ? 'right' : 'left';

      // Carve a subtle paper halo behind glyphs so twigs/specks never collide with letters
      ctx.globalCompositeOperation = 'destination-out';
      ctx.strokeStyle = '#000000';
      ctx.lineWidth = fontSize * 0.55;
      ctx.strokeText(typed, tx, ty);

      // Paint glyph ink in primary text channel (#ff5aff)
      ctx.globalCompositeOperation = 'source-over';
      ctx.fillStyle = '#ff5aff';
      ctx.fillText(typed, tx, ty);

      // Organic hand-inked underline on hover or keyboard focus
      if (state.hoveredBranch === id) {
        const wText = ctx.measureText(typed).width;
        const ux = isRightAligned ? tx - wText : tx;
        drawHandUnderline(ctx, ux, ty + fontSize * 0.58, wText, id.charCodeAt(0) * 97);
      }
    }

    // Identity and contact details share the cover's porous lettering.
    if (chromeOp > 0.02 && introTitleEl && introSubEl) {
      ctx.save();
      ctx.globalAlpha = chromeOp;
      const drawDomLine = (el: HTMLElement, fill: string) => {
        const text = el.textContent?.trim();
        if (!text) return;
        const r = el.getBoundingClientRect();
        if (!r.width || !r.height) return;
        const cs = getComputedStyle(el);
        const fs = parseFloat(cs.fontSize) || 14;
        ctx.font = `${cs.fontWeight || '500'} ${fs}px ${cs.fontFamily}`;
        ctx.textAlign = 'left';
        const tx = r.left;
        const ty = r.top + r.height * 0.5 + 0.5;
        ctx.globalCompositeOperation = 'destination-out';
        ctx.strokeStyle = '#000000';
        ctx.lineWidth = fs * 0.45;
        ctx.strokeText(text, tx, ty);
        ctx.globalCompositeOperation = 'source-over';
        ctx.fillStyle = fill;
        ctx.fillText(text, tx, ty);
        if (el.matches('a:is(:hover, :focus-visible)')) {
          drawHandUnderline(ctx, tx, ty + fs * 0.58, ctx.measureText(text).width, text.charCodeAt(0));
        }
      };
      drawDomLine(introTitleEl, '#ff5aff');
      drawDomLine(introSubEl, '#ff5a5a');
      if (contactEl) drawDomLine(contactEl, '#ff5aff');
      ctx.restore();
    }

    ctx.restore();
    void rawP;
  }

  function drawDryRule(ctx: CanvasRenderingContext2D, x0: number, x1: number, y: number) {
    if (y < -state.scrollPad - 4 || y > state.h + state.scrollPad + 4 || x1 <= x0) return;
    ctx.save();
    ctx.fillStyle = '#ff5a5a';
    const dash = 4;
    const gap = 3;
    for (let x = x0; x < x1; x += dash + gap) {
      const len = Math.min(dash, x1 - x);
      ctx.fillRect(x, y, len, 1.15);
    }
    ctx.restore();
  }

  function renderBranchContentToInk(ctx: CanvasRenderingContext2D, captureTyping = false) {
    if (!webgl || !state.selectedBranch || !branchContentEl || branchContentEl.hidden) {
      return;
    }

    const viewTop = -state.scrollPad;
    const vh = state.h + state.scrollPad;
    const calRect = githubCalEl ? githubCalEl.getBoundingClientRect() : null;

    state.typingRuns = [];
    state.typingTotalMs = 0;

    ctx.save();
    ctx.globalAlpha = 1;

    // 1. Organic dry-ink divider hairlines matching DOM borders
    const visiblePanels = [...branchContentEl.querySelectorAll<HTMLElement>('[data-branch]:not([hidden])')];
    const activePanel = visiblePanels[0] ?? null;

    // Identify hero heading elements to type out character-by-character on fresh page open
    let heroEyebrowEl: HTMLElement | null = null;
    let heroTitleEl: HTMLElement | null = null;
    if (captureTyping) {
      if (activePanel) {
        const openArticle = activePanel.querySelector<HTMLElement>('.writing-article:not([hidden])');
        if (openArticle) {
          heroEyebrowEl = openArticle.querySelector<HTMLElement>('.writing-article__date');
          heroTitleEl = openArticle.querySelector<HTMLElement>('.writing-article__title');
        } else {
          heroEyebrowEl = activePanel.querySelector<HTMLElement>('.section-label');
          heroTitleEl = activePanel.querySelector<HTMLElement>('h2');
        }
      }
    }

    type RawHeroLine = {
      words: TypingWord[];
      font: string;
      letterSpacing: string;
      color: string;
      baselineY: number;
      top: number;
      height: number;
    };
    const rawHero: Record<'eyebrow' | 'title', RawHeroLine[]> = {
      eyebrow: [],
      title: [],
    };

    for (const panel of visiblePanels) {
      const borderedRows = panel.querySelectorAll<HTMLElement>(
        '.experience-row, .project-row, .post-item, .book-row, .github-activity, .writing-article__footer',
      );
      borderedRows.forEach((row) => {
        if (row.closest('[hidden]')) return;
        const r = row.getBoundingClientRect();
        if (r.bottom < viewTop - 4 || r.top > vh + 4 || r.width === 0) return;
        drawDryRule(ctx, r.left, r.right, r.top);
        if (
          row.matches('.experience-row:last-child, .project-row:last-child, .post-item:last-child, .book-row:last-child') &&
          r.bottom <= vh + 4
        ) {
          drawDryRule(ctx, r.left, r.right, r.bottom);
        }
      });

      // Article header bottom divider & horizontal rules inside essays
      const articleHeader = panel.querySelector<HTMLElement>('.writing-article__header');
      if (articleHeader && !articleHeader.closest('[hidden]')) {
        const r = articleHeader.getBoundingClientRect();
        if (r.bottom >= viewTop - 4 && r.bottom <= vh + 4 && r.width > 0) {
          drawDryRule(ctx, r.left, r.right, r.bottom - 1);
        }
      }

      const articleBody = panel.querySelector<HTMLElement>('.writing-article__body');
      if (articleBody && !articleBody.closest('[hidden]')) {
        articleBody.querySelectorAll<HTMLElement>('hr').forEach((hr) => {
          const r = hr.getBoundingClientRect();
          if (r.bottom < viewTop - 4 || r.top > vh + 4 || r.width === 0) return;
          drawDryRule(ctx, r.left, r.right, r.top + r.height * 0.5);
        });

        // Vertical porous e-ink bar on blockquotes
        articleBody.querySelectorAll<HTMLElement>('blockquote').forEach((bq) => {
          const r = bq.getBoundingClientRect();
          if (r.bottom < viewTop - 4 || r.top > vh + 4 || r.height === 0) return;
          ctx.save();
          ctx.fillStyle = '#ff5a5a';
          const y0 = Math.max(viewTop - 4, r.top + 3);
          const y1 = Math.min(vh + 4, r.bottom - 3);
          if (y1 > y0) ctx.fillRect(r.left, y0, 1.8, y1 - y0);
          ctx.restore();
        });

        // Subtle porous e-ink dashed frame around <pre> code blocks
        articleBody.querySelectorAll<HTMLElement>('pre').forEach((pre) => {
          const r = pre.getBoundingClientRect();
          if (r.bottom < viewTop - 4 || r.top > vh + 4 || r.width === 0) return;
          drawDryRule(ctx, r.left, r.right, r.top);
          drawDryRule(ctx, r.left, r.right, r.bottom - 1);
        });

        // Porous e-ink bullets & numbers for article lists
        articleBody.querySelectorAll<HTMLElement>('ul > li, ol > li').forEach((li) => {
          const r = li.getBoundingClientRect();
          if (r.bottom < viewTop - 12 || r.top > vh + 12 || r.width === 0) return;
          const parentList = li.parentElement;
          const cs = getComputedStyle(li);
          const fs = parseFloat(cs.fontSize) || 16;
          const lineH = parseFloat(cs.lineHeight) || fs * 1.6;
          const firstLineMid = r.top + Math.min(r.height * 0.5, lineH * 0.5);
          ctx.save();
          ctx.fillStyle = '#ff5a5a';
          if (parentList?.tagName === 'OL') {
            const idx = [...parentList.children].indexOf(li) + 1;
            ctx.font = `500 ${Math.round(fs * 0.85)}px ${cs.fontFamily}`;
            ctx.textAlign = 'right';
            ctx.textBaseline = 'middle';
            ctx.fillText(`${idx}.`, r.left - 8, firstLineMid + 0.5);
          } else {
            ctx.beginPath();
            ctx.arc(r.left - 11, firstLineMid, 2.1, 0, Math.PI * 2);
            ctx.fill();
          }
          ctx.restore();
        });
      }

      // 2. Render Automattic / Oracle inline SVG logos through the same WebGL porous ink shader
      const logos = panel.querySelectorAll<SVGSVGElement>('.company-logo svg');
      logos.forEach((svg) => {
        const r = svg.getBoundingClientRect();
        if (r.bottom < viewTop - 4 || r.top > vh + 4 || r.width === 0) return;
        const vb = (svg.getAttribute('viewBox') || '0 0 64 64').split(/\s+/).map(Number);
        const vbw = vb[2] || 64;
        const vbh = vb[3] || 64;
        ctx.save();
        ctx.translate(r.left, r.top);
        ctx.scale(r.width / vbw, r.height / vbh);
        ctx.fillStyle = '#ff5a5a';
        svg.querySelectorAll('path').forEach((p) => {
          const d = p.getAttribute('d');
          if (d) ctx.fill(new Path2D(d));
        });
        ctx.restore();
      });
    }

    // 3. Interactive link underlines & inverted chalk-ink hover boxes
    const invertedLinks = new Set<HTMLElement>();
    const interactiveLinkSelector =
      '.text-link, .section-link, .project-link, .github-activity__profile, .github-activity__learn, .writing-article__body a';
    const interactiveLinks = branchContentEl.querySelectorAll<HTMLElement>(interactiveLinkSelector);
    interactiveLinks.forEach((link) => {
      if (link.closest('[hidden]')) return;
      const rects = link.matches('.writing-article__body a')
        ? [...link.getClientRects()]
        : [link.getBoundingClientRect()];
      const isHovered = state.hoveredBranchEl === link;
      if (isHovered) invertedLinks.add(link);

      for (const r of rects) {
        if (r.bottom < viewTop - 4 || r.top > vh + 4 || r.width === 0) continue;
        if (isHovered) {
          ctx.save();
          ctx.globalCompositeOperation = 'source-over';
          ctx.fillStyle = '#ffffff';
          const padX = 4;
          const padY = 2;
          const boxH = Math.min(r.height, 26);
          const boxY = r.top + (r.height - boxH) * 0.5;
          ctx.fillRect(r.left - padX, boxY - padY, r.width + padX * 2, boxH + padY * 2);
          ctx.restore();
        } else if (link.matches('.text-link, .section-link, .project-link, .writing-article__body a')) {
          const lineY =
            link.classList.contains('text-link') || link.matches('.writing-article__body a')
              ? r.bottom - 1
              : r.top + r.height * 0.5 + 10;
          // Seed from the page position so an underline keeps its wobble while it scrolls.
          drawHandUnderline(ctx, r.left, lineY, r.width, Math.round(r.left + r.top + window.scrollY) + 17);
        }
      }
    });

    // 4. Walk every visible text node inside .branch-content and paint it into the WebGL ink buffer
    const range = document.createRange();
    const metricsCache = new Map<string, { ascent: number; descent: number }>();
    const mutedSelector =
      '.section-label, .experience-row__main p, .experience-row time, .project-row__main p, .project-tags .tag, .work-press > span, .post-item time, .post-item__excerpt, .writing-article__date, .writing-article__body blockquote, .writing-article__body figcaption, .writing-status, .book-row__author, .book-row__status, .library-count, .showcase-item p, .github-calendar__months, .github-calendar__weekdays, .github-activity__learn, .github-activity__legend';

    const walker = document.createTreeWalker(branchContentEl, NodeFilter.SHOW_TEXT);
    let node: Node | null;
    while ((node = walker.nextNode())) {
      const raw = node.textContent;
      if (!raw || !raw.trim()) continue;
      const parent = node.parentElement;
      if (!parent) continue;
      if (
        parent.closest('[hidden], .sr-only, .home-shelf, .photo-print, .branch-navigation, svg, script, style, iframe')
      ) {
        continue;
      }

      const pr = parent.getBoundingClientRect();
      if (pr.bottom < viewTop - 24 || pr.top > vh + 24 || pr.width === 0 || pr.height === 0) continue;

      const style = getComputedStyle(parent);
      const font = `${style.fontStyle} ${style.fontWeight} ${style.fontSize} ${style.fontFamily}`;
      const isUpper = style.textTransform === 'uppercase';
      const inCal = Boolean(calRect && parent.closest('.github-calendar'));
      const preEl = parent.closest<HTMLElement>('pre');
      const isExcerpt = parent.classList.contains('post-item__excerpt');
      const hoverLink = parent.closest<HTMLElement>(interactiveLinkSelector);
      const isInverted = Boolean(hoverLink && invertedLinks.has(hoverLink));
      const isMuted = Boolean(parent.closest(mutedSelector));

      ctx.save();
      if (inCal && calRect) {
        ctx.beginPath();
        ctx.rect(calRect.left, calRect.top, calRect.width, calRect.height);
        ctx.clip();
      } else if (preEl) {
        const preRect = preEl.getBoundingClientRect();
        ctx.beginPath();
        ctx.rect(preRect.left, preRect.top, preRect.width, preRect.height);
        ctx.clip();
      } else if (isExcerpt) {
        ctx.beginPath();
        ctx.rect(pr.left, pr.top, pr.width, pr.height);
        ctx.clip();
      }

      ctx.font = font;
      ctx.textAlign = 'left';
      ctx.textBaseline = 'alphabetic';
      if ('letterSpacing' in ctx && style.letterSpacing && style.letterSpacing !== 'normal') {
        (ctx as CanvasRenderingContext2D & { letterSpacing: string }).letterSpacing = style.letterSpacing;
      }

      let metrics = metricsCache.get(font);
      if (!metrics) {
        const m = ctx.measureText('Mg');
        const fs = parseFloat(style.fontSize) || 16;
        metrics = {
          ascent: m.fontBoundingBoxAscent || fs * 0.78,
          descent: m.fontBoundingBoxDescent || fs * 0.22,
        };
        metricsCache.set(font, metrics);
      }

      if (isInverted) {
        ctx.globalCompositeOperation = 'destination-out';
        ctx.globalAlpha = 1;
        ctx.fillStyle = '#000000';
      } else {
        ctx.globalCompositeOperation = 'source-over';
        ctx.fillStyle = isMuted ? '#ff5a5a' : '#ff5aff';
      }

      // Draw "/" separator for adjacent project tags (replaces hidden CSS ::before)
      if (parent.matches('.project-tags .tag + .tag')) {
        const sepY = pr.top + (pr.height - metrics.ascent - metrics.descent) * 0.5 + metrics.ascent;
        ctx.fillText('/', pr.left - 8, sepY);
      }

      // Draw word-by-word at exact browser layout coordinates (100% pixel-aligned wrapping!)
      const heroGroup =
        captureTyping && !isInverted
          ? heroEyebrowEl?.contains(parent)
            ? 'eyebrow'
            : heroTitleEl?.contains(parent)
              ? 'title'
              : null
          : null;

      for (const match of raw.matchAll(/\S+/g)) {
        const start = match.index ?? 0;
        const word = match[0];
        range.setStart(node, start);
        range.setEnd(node, start + word.length);
        const wr = range.getBoundingClientRect();
        if (wr.bottom < viewTop - 12 || wr.top > vh + 12 || wr.width === 0) continue;
        const baselineY = wr.top + (wr.height - metrics.ascent - metrics.descent) * 0.5 + metrics.ascent;
        const renderedWord = isUpper ? word.toUpperCase() : word;

        if (heroGroup) {
          const groupLines = rawHero[heroGroup];
          const color = isMuted ? '#ff5a5a' : '#ff5aff';
          const ls = style.letterSpacing && style.letterSpacing !== 'normal' ? style.letterSpacing : '';
          let line = groupLines[groupLines.length - 1];
          if (
            !line ||
            Math.abs(wr.top - line.top) > Math.max(8, wr.height * 0.45) ||
            line.font !== font ||
            line.color !== color
          ) {
            line = {
              words: [],
              font,
              letterSpacing: ls,
              color,
              baselineY,
              top: wr.top,
              height: wr.height,
            };
            groupLines.push(line);
          }
          line.words.push({ text: renderedWord, x: wr.left });
        } else {
          ctx.fillText(renderedWord, wr.left, baselineY);
        }
      }

      // Hand-inked dotted underline when hovering post/project titles
      if (
        !isInverted &&
        state.hoveredBranchEl &&
        parent.closest('a') === state.hoveredBranchEl &&
        parent.closest('.post-item h3, .project-row > h3')
      ) {
        drawHandUnderline(ctx, pr.left, pr.bottom + 1, pr.width, Math.round(pr.top + window.scrollY) + 31);
      }

      ctx.restore();
    }

    // Build character-by-character typing runs for page headers + GPU vertical ink-wash bounds for the body below
    if (captureTyping) {
      const countLineChars = (line: RawHeroLine) =>
        line.words.reduce((sum, w, idx) => sum + w.text.length + (idx > 0 ? 1 : 0), 0);

      const pushGroupRuns = (
        lines: RawHeroLine[],
        startMs: number,
        targetTotalMs: number,
        minCharMs: number,
        maxCharMs: number,
        showCaret: boolean,
      ) => {
        const totalChars = lines.reduce((sum, l) => sum + countLineChars(l), 0);
        if (totalChars <= 0) return startMs;
        const charMs = Math.min(maxCharMs, Math.max(minCharMs, targetTotalMs / totalChars));
        let cursor = startMs;
        for (const line of lines) {
          const lineChars = countLineChars(line);
          state.typingRuns.push({
            words: line.words,
            totalChars: lineChars,
            font: line.font,
            letterSpacing: line.letterSpacing,
            color: line.color,
            baselineY: line.baselineY,
            top: line.top,
            height: line.height,
            startMs: cursor,
            charMs,
            showCaret,
            isFinalCaret: false,
          });
          cursor += lineChars * charMs;
        }
        return cursor;
      };

      const eyebrowEnd = pushGroupRuns(rawHero.eyebrow, 35, 140, 12, 19, true);
      const titleStart = rawHero.eyebrow.length > 0 ? Math.min(145, eyebrowEnd + 20) : 35;
      const titleEnd = pushGroupRuns(rawHero.title, titleStart, 375, 15, 31, true);

      // Mark the final caret-bearing run so its cursor gently dries/shrinks away once done
      let finalCaretRun: TypingRun | null = null;
      let heroBottom = 0;
      for (const run of state.typingRuns) {
        if (run.showCaret) {
          finalCaretRun = run;
          heroBottom = Math.max(heroBottom, Math.ceil(run.top + run.height + 6));
        }
      }
      if (finalCaretRun) finalCaretRun.isFinalCaret = true;

      state.heroBottomY = heroBottom;
      state.revealStartMs = Math.min(185, (rawHero.eyebrow.length > 0 ? eyebrowEnd : 90) + 45);
      state.revealDurMs = 500;
      state.typingTotalMs = Math.max(titleEnd + 140, state.revealStartMs + state.revealDurMs);
    }

    ctx.restore();
  }

  function drawTypingRuns(ctx: CanvasRenderingContext2D, elapsed: number) {
    if (state.typingRuns.length === 0) return;

    ctx.save();
    ctx.globalCompositeOperation = 'source-over';
    ctx.globalAlpha = 1;
    ctx.textAlign = 'left';
    ctx.textBaseline = 'alphabetic';

    for (const run of state.typingRuns) {
      if (elapsed < run.startMs) continue;

      const charsShown = Math.min(run.totalChars, Math.floor((elapsed - run.startMs) / run.charMs) + 1);
      ctx.font = run.font;
      if ('letterSpacing' in ctx) {
        (ctx as CanvasRenderingContext2D & { letterSpacing: string }).letterSpacing =
          run.letterSpacing || 'normal';
      }
      ctx.fillStyle = run.color;

      let remaining = charsShown;
      let caretX = run.words[0]?.x ?? 0;

      for (let i = 0; i < run.words.length; i++) {
        const w = run.words[i];
        if (i > 0) {
          remaining -= 1;
          if (remaining <= 0) {
            caretX = Math.max(caretX + 3, w.x - 2);
            break;
          }
        }
        if (remaining >= w.text.length) {
          ctx.fillText(w.text, w.x, run.baselineY);
          caretX = w.x + ctx.measureText(w.text).width;
          remaining -= w.text.length;
        } else {
          const partial = w.text.slice(0, remaining);
          ctx.fillText(partial, w.x, run.baselineY);
          caretX = w.x + ctx.measureText(partial).width;
          remaining = 0;
          break;
        }
      }

      // Draw crisp porous chalk-ink typing caret at the live typing edge
      if (run.showCaret) {
        const fullCaretH = Math.max(10, run.height * 0.78);
        const caretMidY = run.top + run.height * 0.5;
        let caretScale = 0;

        if (charsShown < run.totalChars) {
          caretScale = 1;
        } else if (run.isFinalCaret) {
          const endTime = run.startMs + run.totalChars * run.charMs;
          const after = elapsed - endTime;
          if (after >= 0 && after < 120) {
            caretScale = 1 - easeOutCubic(after / 120);
          }
        }

        if (caretScale > 0.05) {
          const h = fullCaretH * caretScale;
          ctx.fillStyle = '#ff5aff';
          ctx.fillRect(caretX + 2.5, caretMidY - h * 0.5, 1.9, h);
        }
      }
    }

    ctx.restore();
  }

  const grownAt = now0 + (initialBranchOpen ? 0 : LOAD_DURATION_MS);
  const perchTail = { at: grownAt + 1600, duration: 1450, pause: 5500, jitter: 5000, queued: false };
  const groundEars = { at: grownAt + 4100, duration: 480, pause: 7000, jitter: 6000, queued: false };
  const groundTail = { at: grownAt + 6500, duration: 1700, pause: 8200, jitter: 4500, queued: false };
  const gestures = [perchTail, groundEars, groundTail];
  let catWakeTimer = 0;

  function petCat(...motions: typeof gestures) {
    if (reducedMotion.matches) return;
    const now = performance.now();
    for (const motion of motions) {
      if (now >= motion.at && now < motion.at + motion.duration) motion.queued = true;
      else motion.at = now;
    }
    window.clearTimeout(catWakeTimer);
    catWakeTimer = 0;
    requestDraw();
  }
  perchTarget?.addEventListener('click', () => petCat(perchTail));
  groundTarget?.addEventListener('click', () => petCat(groundEars, groundTail));

  function catPose(now: number, visible: boolean) {
    if (!visible) {
      window.clearTimeout(catWakeTimer);
      catWakeTimer = 0;
      return { perchSwish: 0, groundSwish: 0, earTwitch: 0, moving: false };
    }
    for (const motion of gestures) {
      if (now >= motion.at + motion.duration) {
        motion.at = motion.queued ? now : now + motion.pause + Math.random() * motion.jitter;
        motion.queued = false;
      }
    }
    const moving = gestures.some(motion => now >= motion.at);
    // Sleep between gestures. An active gesture uses the existing scene frame loop.
    if (!moving && !catWakeTimer) {
      catWakeTimer = window.setTimeout(() => {
        catWakeTimer = 0;
        requestDraw();
      }, Math.ceil(Math.min(perchTail.at, groundEars.at, groundTail.at) - now));
    }
    const swish = (motion: typeof perchTail) => {
      const phase = clamp01((now - motion.at) / motion.duration);
      return Math.sin(2 * Math.PI * phase) * Math.sin(Math.PI * phase);
    };
    const ear = clamp01((now - groundEars.at) / groundEars.duration);
    return {
      perchSwish: swish(perchTail),
      groundSwish: swish(groundTail),
      earTwitch: ear < 0.32 ? easeOutCubic(ear / 0.32) : 1 - easeGlide((ear - 0.32) / 0.68),
      moving,
    };
  }

  document.addEventListener('visibilitychange', requestDraw);

  function tick(now: number) {
    state.rafId = 0;
    syncSize();

    const frameTime = Math.max(1, now - state.lastTick);
    const dt = Math.min(48, frameTime);
    state.lastTick = now;

    const rawP = reducedMotion.matches ? 1 : clamp01((now - state.loadStart) / LOAD_DURATION_MS);
    const branchElapsed = now - state.branchOpenAt - state.branchFadeDelayMs;
    const branchAlpha =
      reducedMotion.matches || !state.selectedBranch
        ? 1
        : easeOutCubic(clamp01(branchElapsed / state.branchFadeDurMs));
    const isBranchFading = Boolean(state.selectedBranch) && branchAlpha < 1;

    if (
      state.typingActive &&
      (!state.selectedBranch ||
        reducedMotion.matches ||
        (!state.branchTextDirty && branchElapsed >= state.typingTotalMs))
    ) {
      if (state.selectedBranch && !reducedMotion.matches && state.typingRuns.length > 0) {
        // Bake the finished hero heading into branchLayerCanvas in <0.1ms with zero DOM reads
        branchLayerCtx.setTransform(state.dpr, 0, 0, state.dpr, 0, state.scrollPad * state.dpr);
        drawTypingRuns(branchLayerCtx, state.typingTotalMs + 1000);
        state.typingRuns = [];
      } else if (state.selectedBranch && reducedMotion.matches) {
        state.branchTextDirty = true;
      }
      state.typingActive = false;
    }
    const isBranchTyping = Boolean(state.selectedBranch) && !reducedMotion.matches && state.typingActive;

    // Follow the latest position, including when the user reverses course mid-glide.
    const approach = (value: number, target: number, time: number) =>
      reducedMotion.matches || Math.abs(value - target) < 0.2
        ? target
        : lerp(value, target, 1 - Math.exp(-frameTime / time));
    const xTarget = state.camTargetX + state.panX;
    const nativeY = window.scrollY;
    const wasMoving = state.camX !== xTarget || state.camY !== state.camTargetY || state.lastScrollY !== nativeY;
    const glide = state.openingGlide;
    if (glide) {
      const progress = clamp01((now - glide.start) / 760);
      const eased = easeGlide(progress);
      state.camX = lerp(glide.x, xTarget, eased);
      state.camY = lerp(glide.y, state.camTargetY, eased);
      if (progress === 1) state.openingGlide = null;
    } else {
      state.camX = approach(state.camX, xTarget, 215);
      state.camY = approach(state.camY, state.camTargetY, 265);
    }
    state.lastScrollY = nativeY;
    const isPanning = Boolean(state.openingGlide) || state.camX !== xTarget || state.camY !== state.camTargetY;
    if (wasMoving && !isPanning) state.dirty = true;
    if (state.panels.length) {
      // DOM images, selection and link hit areas travel with the ink. The back control stays in its bezel.
      const dx = state.camX - state.camTargetX;
      const dy = state.camY - state.camTargetY;
      const translation = dx || dy ? `${dx.toFixed(2)}px ${dy.toFixed(2)}px` : '';
      if (state.panelTranslation !== translation) {
        state.panelTranslation = translation;
        for (const panel of state.panels) panel.style.translate = translation;
        state.branchTextDirty = true;
        state.dirty = true;
      }
    }

    // Smooth reading-column veil timed in lockstep with the camera glide
    const veilProgress = reducedMotion.matches ? 1 : clamp01((now - state.veilStartAt) / state.veilDurMs);
    const isVeilMoving =
      !reducedMotion.matches && veilProgress < 1 && Math.abs(state.veilTarget - state.veilFrom) > 0.002;
    state.veilAlpha = isVeilMoving
      ? lerp(state.veilFrom, state.veilTarget, easeGlide(veilProgress))
      : state.veilTarget;

    // Selected leafy branch blooms smoothly outward on click and retracts on return to cover
    const bloomT = reducedMotion.matches ? 1 : clamp01((now - state.bloomStartAt) / state.bloomDurMs);
    const isBlooming =
      !reducedMotion.matches && bloomT < 1 && Math.abs(state.bloomTarget - state.bloomFrom) > 0.002;
    state.bloomProgress = isBlooming
      ? lerp(state.bloomFrom, state.bloomTarget, easeGlide(bloomT))
      : state.bloomTarget;
    if (!isBlooming && state.bloomProgress <= 0.002 && !state.selectedBranch) {
      state.bloomBranchId = null;
    }

    const coverTarget = state.selectedBranch ? 0 : 1;
    const coverDiff = coverTarget - state.coverUiAlpha;
    const isCoverFading = !reducedMotion.matches && Math.abs(coverDiff) > 0.004;
    if (isCoverFading) {
      // On return to cover, wait gently until the veil begins clearing before fading labels back in
      if (!state.selectedBranch && state.veilAlpha > 0.52) {
        // Hold cover labels back slightly while veil dissolves
      } else {
        const tau = state.selectedBranch ? 28 : 115;
        state.coverUiAlpha += coverDiff * (1 - Math.exp(-dt / tau));
      }
    } else {
      state.coverUiAlpha = coverTarget;
    }

    const parDx = state.parTargetX - state.parX;
    const parDy = state.parTargetY - state.parY;
    const isParMoving = !reducedMotion.matches && (Math.abs(parDx) > 0.08 || Math.abs(parDy) > 0.08);
    if (isParMoving) {
      const parFactor = 1 - Math.exp(-dt / 115);
      state.parX += parDx * parFactor;
      state.parY += parDy * parFactor;
    } else {
      state.parX = state.parTargetX;
      state.parY = state.parTargetY;
    }

    const isGrowing = rawP < 1;
    const scrollY = nativeY - state.camY;
    const catsVisible = !state.scrollPad && !reducedMotion.matches && !document.hidden && Math.abs(scrollY) < state.h;
    const pose = catPose(now, catsVisible);
    const catsMoving = pose.moving;

    if (
      state.dirty ||
      isGrowing ||
      catsMoving ||
      isPanning ||
      isVeilMoving ||
      isBlooming ||
      isCoverFading ||
      isParMoving ||
      isBranchFading ||
      isBranchTyping
    ) {
      state.dirty = false;
      inkCtx.setTransform(1, 0, 0, 1, 0, 0);
      inkCtx.clearRect(0, 0, inkCanvas.width, inkCanvas.height);
      const pad = state.scrollPad;
      if (pad) {
        if (nativeY !== state.sheetScrollY) state.branchTextDirty = true;
        state.sheetScrollY = nativeY;
        sceneEl.style.setProperty('--ink-sheet-top', `${nativeY - pad}px`);
      }
      inkCtx.setTransform(state.dpr, 0, 0, state.dpr, 0, pad * state.dpr);

      const isAnimating = isGrowing || isPanning || isVeilMoving || isBlooming || isCoverFading ||
        isParMoving || isBranchFading || isBranchTyping;
      const rowStep = state.inkScrollY === null ? NaN : (scrollY - state.inkScrollY) * state.dpr;
      const scrollStep = Math.round(rowStep) / state.dpr;
      // Repaint everything unless only the page (by whole device pixels) and the cats moved since a still frame.
      let areas: Rect[] | null = null;
      if (
        webgl?.gl2 && state.selectedBranch && !pad && !isAnimating && Math.abs(scrollStep) < state.h &&
        Math.abs(rowStep - Math.round(rowStep)) < 0.01 && Number.isInteger(state.h * state.dpr)
      ) {
        const rects: Rect[] = [scrollStep > 0 ? [0, state.h - scrollStep, state.w, state.h] : [0, 0, state.w, -scrollStep]];
        const snap = (value: number, round: (n: number) => number) => round(value * state.dpr) / state.dpr;
        // The soil is left out while the page is at the top.
        if (scrollY > 0 !== state.inkScrollY! > 0) {
          rects.push([0, snap(state.h - getFrameWidth(state.w) - 3 - scrollY, Math.floor), state.w, state.h]);
        }
        if ((catsMoving || state.catsPainted) && state.landscape) {
          for (const cat of [state.landscape.perch, state.landscape.ground]) {
            // drawSeatedCat clips each cat to 135 units either side, 178 above its seat and 180 below.
            const x = cat.x + state.camX;
            const y = cat.y - scrollY;
            rects.push([
              snap(x - 135 * cat.scale, Math.floor), snap(y - 178 * cat.scale, Math.floor),
              snap(x + 135 * cat.scale, Math.ceil), snap(y + 180 * cat.scale, Math.ceil),
            ]);
          }
        }
        areas = rects
          .map(([x0, y0, x1, y1]): Rect => [Math.max(0, x0), Math.max(0, y0), Math.min(state.w, x1), Math.min(state.h, y1)])
          .filter(([x0, y0, x1, y1]) => x1 > x0 && y1 > y0);
      }
      if (areas) {
        inkCtx.save();
        inkCtx.beginPath();
        for (const [x0, y0, x1, y1] of areas) inkCtx.rect(x0, y0, x1 - x0, y1 - y0);
        inkCtx.clip();
      }

      let anchors: Record<BranchId, BranchAnchor>;
      if (isGrowing) {
        const landscape = drawLandscape(inkCtx, rawP, state.camX);
        drawCats(inkCtx, landscape, rawP, pose);
        anchors = landscape.anchors;
      } else {
        ensureSceneCache();
        const groundY = state.h - getFrameWidth(state.w) - 3 - scrollY;
        if (scrollY > 0 || pad) drawUnderground(groundY);
        inkCtx.drawImage(
          sceneCacheCanvas,
          cachePosition(state.camX - state.scenePad),
          cachePosition(-scrollY),
          state.w + state.scenePad * 2,
          state.h,
        );
        anchors = {} as Record<BranchId, BranchAnchor>;
        const landscape = state.landscape!;
        inkCtx.save();
        inkCtx.translate(state.camX, -scrollY);
        drawCats(inkCtx, landscape, 1, pose);
        inkCtx.restore();
        const base = landscape.anchors;
        for (const id of BRANCH_IDS) {
          const b = base[id];
          anchors[id] = {
            ...b,
            x: b.x + state.camX,
            y: b.y - scrollY,
            leafBase: { x: b.leafBase.x + state.camX, y: b.leafBase.y - scrollY },
          };
        }
      }

      // Sync accessible cover link DOM positions ONLY when values change (zero style thrash during pans!)
      if (!state.selectedBranch || isGrowing) {
        for (const id of BRANCH_IDS) {
          const entry = branchLinks.get(id);
          const a = anchors[id];
          if (!entry || !a) continue;
          const lx = Math.round(a.x);
          const ly = Math.round(a.y);
          if (lx !== entry.lastLeft) {
            entry.el.style.left = `${lx}px`;
            entry.lastLeft = lx;
          }
          if (ly !== entry.lastTop) {
            entry.el.style.top = `${ly}px`;
            entry.lastTop = ly;
          }
          const reveal = reducedMotion.matches ? 1 : easeOutCubic(a.labelReveal);
          const chars = Math.ceil(entry.fullText.length * reveal);
          if (chars !== entry.lastChars) {
            entry.labelEl.textContent = chars > 0 ? entry.fullText.slice(0, chars) : '';
            entry.lastChars = chars;
          }
          const vis = chars > 0 ? 'visible' : 'hidden';
          if (vis !== entry.lastVis) {
            entry.el.style.visibility = vis;
            entry.lastVis = vis;
          }
        }
      }

      const chromeOp = reducedMotion.matches ? 1 : easeOutCubic(clamp01((rawP - 0.76) / 0.22));
      const nextChromeStr = state.selectedBranch ? '' : (chromeOp * state.coverUiAlpha).toFixed(3);
      if (nextChromeStr !== state.lastChromeOpStr) {
        if (introEl) introEl.style.opacity = nextChromeStr;
        if (contactEl) contactEl.style.opacity = nextChromeStr;
        state.lastChromeOpStr = nextChromeStr;
      }

      // Paint cover typography into WebGL while on cover or during the opening cross-fade lead-in
      const showBranchText = Boolean(state.selectedBranch) && branchAlpha > 0.005;
      if (!showBranchText) {
        renderCoverTextToInk(anchors, rawP, chromeOp, state.coverUiAlpha);
      }

      // On narrow mobile screens, bloom the leafy branch behind the reading veil so it never collides with full-width text
      if (state.w < 768 && state.bloomBranchId && state.bloomProgress > 0.01) {
        drawActiveBloomingBranch(inkCtx, anchors[state.bloomBranchId], state.bloomProgress, state.bloomBranchId);
      }

      // Smoothly clear overhanging twigs behind the open reading column while keeping the panoramic meadow continuous
      if (state.veilAlpha > 0.01) {
        const frameW = getFrameWidth(state.w);
        const baseY = state.h - frameW - 3 - scrollY;
        const isNarrow = state.w < 768;
        const sy = getTreeHeight(state.h, frameW, isNarrow) / 366;
        const activeSide = state.veilSide;

        inkCtx.save();
        // The soil already leaves the actual reading column clear on both sides.
        inkCtx.beginPath();
        inkCtx.rect(0, -pad, state.w, Math.max(0, baseY + 10 + pad));
        inkCtx.clip();
        inkCtx.globalCompositeOperation = 'destination-out';
        if (isNarrow && activeSide !== 'contact') {
          const margin = frameW + 20;
          const edge = activeSide === 'right' ? 0 : state.w;
          const inside = activeSide === 'right' ? margin : state.w - margin;
          const grad = inkCtx.createLinearGradient(edge, 0, inside, 0);
          grad.addColorStop(0, 'transparent');
          grad.addColorStop(1, `rgba(0, 0, 0, ${0.94 * state.veilAlpha})`);
          inkCtx.fillStyle = grad;
          inkCtx.fillRect(0, -pad, state.w, state.h + 2 * pad);
        } else {
          const grad =
            activeSide === 'left'
              ? inkCtx.createLinearGradient(state.w * 0.49, 0, state.w * 0.61, 0)
              : inkCtx.createLinearGradient(state.w * 0.51, 0, state.w * 0.39, 0);
          grad.addColorStop(0, `rgba(0, 0, 0, ${(0.97 * state.veilAlpha).toFixed(3)})`);
          grad.addColorStop(1, 'rgba(0, 0, 0, 0)');
          inkCtx.fillStyle = grad;
          if (activeSide === 'left') inkCtx.fillRect(0, 0, state.w * 0.61, state.h);
          else inkCtx.fillRect(state.w * 0.39, 0, state.w * 0.61, state.h);
        }
        inkCtx.restore();

        // Restore the unbroken grass line across the frame. Leave room only for inked text.
        if (baseY + 10 > -pad && baseY - state.meadowStripH < state.h + pad) {
          if (isGrowing) {
            drawMeadow(inkCtx, state.w, baseY, 1, sy, state.camX, 0, 0);
          } else {
            inkCtx.drawImage(
              meadowCacheCanvas,
              cachePosition(state.camX - state.scenePad),
              cachePosition(baseY - state.meadowStripH + 8),
              state.w + state.scenePad * 2,
              state.meadowStripH,
            );
          }
          clearGrassBehindText(baseY);
        }

        // On desktop, bloom the clicked branch with unfurling leaves cleanly into the open space beside the page
        if (!isNarrow && state.bloomBranchId && state.bloomProgress > 0.01) {
          drawActiveBloomingBranch(inkCtx, anchors[state.bloomBranchId], state.bloomProgress, state.bloomBranchId);
        }

        // Re-render cached branch typography ONLY when DOM content, scroll, hover, or layout changed
        if (state.selectedBranch) {
          if (state.branchTextDirty) {
            branchLayerCtx.setTransform(1, 0, 0, 1, 0, 0);
            branchLayerCtx.clearRect(0, 0, branchLayerCanvas.width, branchLayerCanvas.height);
            branchLayerCtx.setTransform(state.dpr, 0, 0, state.dpr, 0, state.scrollPad * state.dpr);
            renderBranchContentToInk(branchLayerCtx, state.typingActive);
            state.branchTextDirty = false;
          }

          if (branchAlpha > 0.005) {
            inkCtx.save();
            inkCtx.globalCompositeOperation = 'source-over';
            inkCtx.drawImage(branchLayerCanvas, 0, -pad, state.w, state.h + 2 * pad);
            if (state.typingActive && !reducedMotion.matches && branchElapsed >= 0) {
              drawTypingRuns(inkCtx, branchElapsed);
            }
            inkCtx.restore();
          }
        }

      }

      const shaderTextAlpha = showBranchText ? branchAlpha : state.coverUiAlpha;
      // Let Firefox show the body as the branch opens. The heading keeps its own typing rhythm.
      const revealActive = showBranchText && state.typingActive && !reducedMotion.matches && !isGecko;
      const revealFeather = 85;
      let revealFrontY = state.h + revealFeather * 2;
      if (revealActive) {
        const revealT = easeGlide(clamp01((branchElapsed - state.revealStartMs) / state.revealDurMs));
        revealFrontY = lerp(state.heroBottomY - revealFeather, state.h + revealFeather + 24, revealT);
      }
      if (areas) inkCtx.restore();
      presentFrame(shaderTextAlpha, scrollY, revealFrontY, revealFeather, state.heroBottomY, revealActive, areas);
      state.inkScrollY = isAnimating ? null : scrollY;
      state.catsPainted = catsMoving;
    }

    // Paint one final frame in the resting pose before going idle.
    if (isGrowing || catsMoving) state.dirty = true;
    if (
      state.dirty ||
      isPanning ||
      isVeilMoving ||
      isBlooming ||
      isCoverFading ||
      isParMoving ||
      isBranchFading ||
      state.typingActive
    ) {
      state.rafId = requestAnimationFrame(tick);
    }
  }

  // Hover & keyboard focus feedback on twigs
  for (const [id, entry] of branchLinks) {
    const enter = () => {
      if (state.hoveredBranch !== id) {
        state.hoveredBranch = id;
        state.sceneCacheDirty = true;
        requestDraw();
      }
    };
    const leave = () => {
      if (state.hoveredBranch === id) {
        state.hoveredBranch = null;
        state.sceneCacheDirty = true;
        requestDraw();
      }
    };
    entry.el.addEventListener('mouseenter', enter);
    entry.el.addEventListener('mouseleave', leave);
    entry.el.addEventListener('focus', enter);
    entry.el.addEventListener('blur', leave);
  }

  // Listen to branch navigation transitions
  document.addEventListener('eink:branchchange', (event) => {
    const detail = (event as CustomEvent<BranchChangeDetail>).detail;
    const prevSelected = state.selectedBranch;
    const nextRouteKey = detail.routeKey ?? detail.selected;
    const routeChanged = nextRouteKey !== state.routeKey;
    const openingFromCover = !prevSelected && Boolean(detail.selected);
    const ts = performance.now();

    state.selectedBranch = detail.selected;
    // From a long article, carry the return glide over the last part of the approach to the tree.
    if (prevSelected && !detail.selected) state.camY -= Math.min(state.lastScrollY, state.h * 0.55);
    state.lastScrollY = window.scrollY;
    for (const panel of state.panels) panel.style.removeProperty('translate');
    state.panels = branchPanels.filter(panel => !panel.hidden);
    state.panelTranslation = '';
    state.routeKey = nextRouteKey;
    state.branchSide = detail.side;
    if (detail.selected) state.veilSide = detail.selected === 'contact' ? 'contact' : detail.side;
    if (state.hoveredBranch) {
      state.hoveredBranch = null;
      state.sceneCacheDirty = true;
    }
    state.hoveredBranchEl = null;
    state.branchTextDirty = true;

    // Let the clicked leaf finish opening before the phone's full-width reading panel covers it.
    const mobileBloomDelay = openingFromCover && detail.selected !== 'contact' &&
      state.w < 768 && !reducedMotion.matches ? (isGecko ? 120 : 480) : 0;
    const nextVeilTarget = detail.selected ? 1 : 0;
    if (nextVeilTarget !== state.veilTarget || reducedMotion.matches) {
      state.veilFrom = state.veilAlpha;
      state.veilTarget = nextVeilTarget;
      state.veilDurMs = detail.selected ? 360 : 340;
      state.veilStartAt = reducedMotion.matches ? ts - state.veilDurMs - 10 : ts + mobileBloomDelay;
      if (reducedMotion.matches) state.veilAlpha = nextVeilTarget;
    }

    if (detail.selected) {
      // Ensure scene is fully grown if a branch is clicked mid-intro
      state.loadStart = ts - LOAD_DURATION_MS - 100;
      const validId = BRANCH_IDS.find(id => id === detail.selected);
      const prevBloomId = state.bloomBranchId;
      if (!validId) {
        state.bloomBranchId = null;
        state.bloomFrom = state.bloomTarget = state.bloomProgress = 0;
      }
      if (validId && (validId !== prevBloomId || state.bloomTarget < 1)) {
        state.bloomBranchId = validId;
        state.bloomFrom = validId === prevBloomId && !openingFromCover ? state.bloomProgress : 0;
        state.bloomTarget = 1;
        state.bloomDurMs = 480;
        state.bloomStartAt = reducedMotion.matches ? ts - state.bloomDurMs - 10 : ts;
        if (reducedMotion.matches) state.bloomProgress = 1;
      }
      if (routeChanged) {
        state.branchOpenAt = ts;
        state.branchFadeDelayMs = openingFromCover ? mobileBloomDelay + (isGecko ? 0 : 75) : 0;
        state.branchFadeDurMs = isGecko ? 120 : openingFromCover ? 210 : 150;
        state.typingActive = !reducedMotion.matches;
      }
      if (reducedMotion.matches) {
        state.coverUiAlpha = 0;
        state.typingActive = false;
      }
    } else {
      state.typingActive = false;
      state.typingRuns = [];
      if (state.bloomBranchId && state.bloomTarget > 0) {
        state.bloomFrom = state.bloomProgress;
        state.bloomTarget = 0;
        state.bloomDurMs = 340;
        state.bloomStartAt = reducedMotion.matches ? ts - state.bloomDurMs - 10 : ts;
        if (reducedMotion.matches) {
          state.bloomProgress = 0;
          state.bloomBranchId = null;
        }
      }
      if (reducedMotion.matches) {
        state.coverUiAlpha = 1;
      }
    }

    updateCamTarget(true);
    requestDraw();
  });

  // Re-sync WebGL typography whenever async content (e.g. writing posts or article images) loads
  document.addEventListener('eink:contentupdate', () => {
    requestBranchRedraw();
  });

  // Keep WebGL branch text synced synchronously with page & horizontal calendar/code scrolling
  window.addEventListener('wheel', (event) => {
    if (!state.panels.length || event.ctrlKey || !event.deltaX || state.w < 768) return;
    const nestedScroller = event.composedPath().some(el =>
      el instanceof HTMLElement && el.scrollWidth > el.clientWidth &&
      /^(auto|scroll)$/.test(getComputedStyle(el).overflowX));
    if (nestedScroller) return;
    const unit = event.deltaMode === 1 ? 16 : event.deltaMode === 2 ? state.w : 1;
    const limit = Math.min(40, state.w * 0.035);
    state.panX = Math.max(-limit, Math.min(limit, state.panX - event.deltaX * unit));
    requestDraw();
  }, { passive: true });
  window.addEventListener(
    'scroll',
    () => {
      if (state.selectedBranch) {
        // If user scrolls immediately, finish the typing reveal so scrolled text is instant
        if (state.typingActive && window.scrollY > 8) {
          state.typingActive = false;
        }
        const y = window.scrollY;
        state.lastScrollY = y;
        // The current strip scrolls with the DOM. Recenter it before either edge is exposed.
        if (!state.scrollPad || Math.abs(y - state.sheetScrollY) >= state.scrollPad * 0.25) {
          state.branchTextDirty = true;
          requestScrollDraw();
        }
      }
    },
    { passive: true },
  );

  githubCalEl?.addEventListener(
    'scroll',
    () => {
      if (state.selectedBranch) requestBranchRedraw();
    },
    { passive: true },
  );

  if (branchContentEl) {
    branchContentEl.addEventListener(
      'scroll',
      () => {
        if (state.selectedBranch) requestBranchRedraw();
      },
      { capture: true, passive: true },
    );
    if (typeof ResizeObserver !== 'undefined') {
      let lastObsW = 0;
      let lastObsH = 0;
      const ro = new ResizeObserver((entries) => {
        const rect = entries[0]?.contentRect;
        const rw = rect ? Math.round(rect.width) : 0;
        const rh = rect ? Math.round(rect.height) : 0;
        if (rw === lastObsW && rh === lastObsH) return;
        lastObsW = rw;
        lastObsH = rh;
        // Skip redundant rebuild if branchTextDirty is already pending or mid-typing
        if (state.selectedBranch && !state.branchTextDirty && !state.typingActive) {
          requestBranchRedraw();
        }
      });
      ro.observe(branchContentEl);
    }
  }

  // Track hover/focus inside open branch reading sheets for inverted chalk-ink link highlights
  if (branchContentEl) {
    const updateHoveredLink = (target: EventTarget | null) => {
      const link = target instanceof Element ? target.closest<HTMLElement>('a') : null;
      const next = link && !link.closest('.home-shelf, .github-day') ? link : null;
      if (next !== state.hoveredBranchEl) {
        state.hoveredBranchEl = next;
        requestBranchRedraw();
      }
    };
    branchContentEl.addEventListener('pointerover', (e) => updateHoveredLink(e.target), { passive: true });
    branchContentEl.addEventListener(
      'pointerleave',
      () => {
        if (state.hoveredBranchEl) {
          state.hoveredBranchEl = null;
          requestBranchRedraw();
        }
      },
      { passive: true },
    );
    branchContentEl.addEventListener('focusin', (e) => updateHoveredLink(e.target));
    branchContentEl.addEventListener('focusout', () => {
      if (state.hoveredBranchEl) {
        state.hoveredBranchEl = null;
        requestBranchRedraw();
      }
    });
  }

  // Gentle paper grain parallax on mouse move (desktop pointers only, like natochi.cv)
  window.addEventListener(
    'pointermove',
    (e) => {
      if (e.pointerType !== 'mouse' || reducedMotion.matches) return;
      const nx = (e.clientX / Math.max(1, state.w) - 0.5) * 2;
      const ny = (e.clientY / Math.max(1, state.h) - 0.5) * 2;
      state.parTargetX = -nx * 3.5;
      state.parTargetY = -ny * 3.5;
      requestDraw();
    },
    { passive: true },
  );

  window.addEventListener('resize', () => {
    syncSize();
    requestDraw();
  });

  reducedMotion.addEventListener('change', () => {
    if (reducedMotion.matches) {
      state.loadStart = performance.now() - LOAD_DURATION_MS - 100;
      updateCamTarget(false);
      state.veilFrom = state.veilTarget = state.veilAlpha = state.selectedBranch ? 1 : 0;
      state.bloomFrom = state.bloomTarget = state.bloomProgress = state.selectedBranch ? 1 : 0;
      if (!state.selectedBranch) state.bloomBranchId = null;
      state.coverUiAlpha = state.selectedBranch ? 0 : 1;
      state.typingActive = false;
      state.typingRuns = [];
      state.parX = state.parY = state.parTargetX = state.parTargetY = 0;
    }
    requestBranchRedraw();
  });

  for (const event of ['pointerover', 'pointerout', 'focusin', 'focusout']) {
    contactEl?.addEventListener(event, requestDraw);
  }

  // Redraw crisp WebGL cover & branch text as soon as web fonts finish loading
  document.fonts?.ready.then(() => requestBranchRedraw());

  syncSize();
  updateCamTarget(false);
  requestDraw();
}
