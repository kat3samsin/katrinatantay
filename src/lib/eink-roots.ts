type Point = readonly [number, number];

// Pass a smooth curve through each knot, so a smaller root can sprout
// from the exact point where its parent bends.
function traceEdge(ctx: CanvasRenderingContext2D, points: Point[]) {
  for (let i = 0; i < points.length - 1; i++) {
    const previous = points[Math.max(0, i - 1)];
    const start = points[i];
    const end = points[i + 1];
    const next = points[Math.min(points.length - 1, i + 2)];
    ctx.bezierCurveTo(
      start[0] + (end[0] - previous[0]) / 6,
      start[1] + (end[1] - previous[1]) / 6,
      end[0] - (next[0] - start[0]) / 6,
      end[1] - (next[1] - start[1]) / 6,
      end[0], end[1],
    );
  }
}

export function drawTreeRoots(ctx: CanvasRenderingContext2D, x: number, groundY: number, scale: number) {
  ctx.save();
  ctx.translate(x, groundY);
  ctx.scale(scale, scale);
  ctx.fillStyle = '#ffffff';

  function root(width: number, ...points: Point[]) {
    const left: Point[] = [];
    const right: Point[] = [];
    for (let i = 0; i < points.length; i++) {
      const before = points[Math.max(0, i - 1)];
      const after = points[Math.min(points.length - 1, i + 1)];
      const dx = after[0] - before[0];
      const dy = after[1] - before[1];
      const radius = width * 0.5 * (1 - i / (points.length - 1));
      const offset = radius / Math.hypot(dx, dy);
      const [px, py] = points[i];
      left.push([px - dy * offset, py + dx * offset]);
      right.push([px + dy * offset, py - dx * offset]);
    }
    ctx.beginPath();
    ctx.moveTo(...left[0]);
    traceEdge(ctx, left);
    traceEdge(ctx, right.reverse());
    ctx.closePath();
    ctx.fill();
  }

  // Shallow laterals follow the topsoil. The deeper roots hook around
  // pockets of earth, with open spaces between their forks.
  root(13, [-7, -5], [-29, 23], [-63, 46], [-98, 68], [-119, 103], [-120, 145], [-104, 192], [-100, 223], [-111, 249], [-141, 264], [-175, 267]);
  root(10, [-11, -4], [-43, 9], [-74, 12], [-99, 9], [-135, 18], [-163, 31], [-193, 32], [-219, 29], [-248, 36]);
  root(12, [2, -5], [2, 28], [8, 51], [4, 83], [8, 118], [27, 158], [32, 186], [23, 211], [24, 238], [38, 265], [43, 292]);
  root(14, [7, -5], [16, 21], [44, 40], [86, 40], [113, 46], [138, 69], [145, 100], [138, 150], [139, 189], [154, 216], [180, 245], [191, 265]);
  root(10, [9, -3], [39, 10], [65, 12], [94, 25], [121, 28], [151, 20], [177, 19], [210, 33], [242, 47], [266, 49]);

  root(6.4, [-63, 46], [-97, 56], [-137, 66], [-157, 79], [-173, 107], [-197, 119], [-222, 119]);
  root(3.6, [-98, 68], [-123, 81], [-142, 105], [-151, 139], [-171, 163], [-193, 177]);
  root(3.5, [-135, 18], [-146, 35], [-169, 49], [-189, 73], [-205, 83]);
  root(2.8, [-120, 145], [-119, 172], [-103, 197], [-72, 211], [-50, 225], [-47, 250], [-58, 278], [-78, 302], [-82, 324]);
  root(1.7, [-104, 192], [-79, 202], [-50, 206], [-28, 214], [-11, 219], [7, 214]);
  root(2.6, [4, 83], [20, 103], [44, 114], [66, 117], [78, 124]);
  root(2.5, [8, 118], [0, 140], [-14, 158], [-38, 178], [-53, 201], [-54, 217]);
  root(2.3, [23, 211], [4, 220], [-24, 224], [-44, 234], [-57, 253]);
  root(5, [44, 40], [69, 32], [90, 25], [112, 24], [135, 30], [153, 29]);
  root(3.6, [138, 69], [160, 83], [187, 89], [210, 101], [226, 124], [232, 153], [246, 177]);
  root(3.3, [145, 100], [126, 120], [102, 131], [78, 148], [64, 171], [45, 182]);
  root(2.1, [138, 150], [116, 169], [95, 176], [78, 188], [72, 206]);
  root(2.6, [151, 20], [171, 32], [185, 57], [205, 79], [218, 93]);
  root(1.8, [210, 33], [225, 34], [240, 30], [255, 33], [271, 43]);

  // Fine feeders gather in small, uneven tufts, with a few stray tips.
  root(1.5, [-142, 105], [-161, 117], [-170, 134], [-180, 140]);
  root(1.1, [-161, 117], [-169, 120], [-178, 131], [-185, 134]);
  root(1.2, [-142, 105], [-141, 120], [-145, 135], [-141, 149]);
  root(0.9, [-151, 139], [-166, 148], [-179, 160]);
  root(1.1, [-151, 139], [-150, 155], [-159, 173], [-169, 182]);
  root(0.8, [-159, 173], [-160, 186], [-165, 193]);
  root(1.2, [-173, 107], [-183, 100], [-199, 100], [-212, 94]);
  root(1, [-169, 49], [-172, 62], [-178, 70]);
  root(1.1, [-47, 250], [-70, 263], [-81, 279], [-96, 284]);
  root(0.9, [-58, 278], [-60, 294], [-69, 312]);
  root(0.8, [-78, 302], [-93, 307], [-101, 316]);
  root(1.3, [32, 186], [15, 196], [2, 197], [-13, 207]);
  root(1.2, [15, 196], [5, 210], [-7, 218]);
  root(1.1, [23, 211], [22, 219], [14, 233], [10, 245]);
  root(0.9, [30, 225], [39, 227], [50, 236]);
  root(1.6, [23, 211], [30, 225], [49, 240], [56, 255]);
  root(1, [24, 238], [17, 260], [9, 270]);
  root(0.8, [38, 265], [51, 277], [57, 290]);
  root(1.1, [126, 120], [118, 139], [110, 146]);
  root(1.4, [78, 148], [56, 149], [39, 159], [30, 172]);
  root(0.8, [56, 149], [44, 146], [33, 150]);
  root(0.9, [64, 171], [56, 185], [47, 190]);
  root(1.2, [210, 101], [222, 99], [242, 110], [254, 127]);
  root(1.3, [226, 124], [224, 146], [214, 163], [209, 180]);
  root(0.9, [232, 153], [247, 164], [264, 174]);
  ctx.restore();
}
