// A rotated halftone screen. The photograph controls the size of each silver dot.
function screenPrint(image: HTMLImageElement) {
  const canvas = image.nextElementSibling;
  if (!(canvas instanceof HTMLCanvasElement) || !image.naturalWidth || !image.clientWidth) return;

  const width = image.clientWidth * 2;
  const height = Math.round(width * image.naturalHeight / image.naturalWidth);
  if (!canvas.hidden && canvas.width === width && canvas.height === height) return;
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  if (!ctx) return;
  canvas.width = width;
  canvas.height = height;
  ctx.drawImage(image, 0, 0, width, height);
  const frame = ctx.getImageData(0, 0, width, height);
  const pixels = frame.data;
  const pitch = 2 * Math.max(2.65, Math.min(3.6, image.clientWidth / 74));
  const angle = -22 * Math.PI / 180;
  const cos = Math.cos(angle) / pitch;
  const sin = Math.sin(angle) / pitch;
  const radii = Array.from({ length: 256 }, (_, tone) => {
    const light = Math.max(0, Math.min(1, (tone - 12) / 224));
    return 0.70 * Math.pow(light, 1.03);
  });
  let seed = 93;
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const i = (y * width + x) * 4;
      const tone = (54 * pixels[i] + 183 * pixels[i + 1] + 19 * pixels[i + 2]) >> 8;
      const u = x * cos + y * sin;
      const v = y * cos - x * sin;
      const dx = u - Math.round(u);
      const dy = v - Math.round(v);
      const coverage = Math.min(1, Math.max(0, (radii[tone] - Math.sqrt(dx * dx + dy * dy)) * pitch + 0.5));
      // Tiny breaks in the ink keep bright areas porous, even where neighbouring dots meet.
      seed = (Math.imul(seed, 1664525) + 1013904223) | 0;
      const grain = seed >>> 24;
      const ink = coverage * (grain < 24 ? 0.13 + grain / 65 : 1 - (grain & 7) / 120);
      pixels[i] = 42 + 146 * ink;
      pixels[i + 1] = 40 + 152 * ink;
      pixels[i + 2] = 44 + 156 * ink;
    }
  }
  ctx.putImageData(frame, 0, 0);
  canvas.hidden = false;
}

const observer = new ResizeObserver(entries => {
  for (const entry of entries) screenPrint(entry.target as HTMLImageElement);
});
for (const image of document.querySelectorAll<HTMLImageElement>('.photo-print img')) {
  image.addEventListener('load', () => screenPrint(image));
  observer.observe(image);
}
