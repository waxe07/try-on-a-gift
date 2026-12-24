/**
 * A liquid shape: any number of rounded rectangles merge into one body, like drops.
 *
 * One distance field gives the glass everything it needs:
 *   the outline - for the clip, the rim highlight and the shadow;
 *   the map     - where to shift every point of the background (refraction at the rounded edge).
 */

export type Shape = { x: number; y: number; w: number; h: number; r: number };
export type Box = { x: number; y: number; w: number; h: number };

/** Distance to a rounded rectangle, negative inside. */
function distance(px: number, py: number, s: Shape) {
  const hw = s.w / 2, hh = s.h / 2, r = Math.min(s.r, hw, hh);
  const qx = Math.abs(px - s.x - hw) - hw + r, qy = Math.abs(py - s.y - hh) - hh + r;
  const ox = qx > 0 ? qx : 0, oy = qy > 0 ? qy : 0;
  return Math.sqrt(ox * ox + oy * oy) + Math.min(Math.max(qx, qy), 0) - r;
}

export type Field = { values: Float32Array; nx: number; ny: number; step: number; box: Box };

/** blend is the distance in pixels at which shapes start to reach for each other. Zero is a plain union. */
export function buildField(shapes: Shape[], blend: number, box: Box, step = 1): Field {
  const nx = Math.ceil(box.w / step) + 1, ny = Math.ceil(box.h / step) + 1;
  const values = new Float32Array(nx * ny);
  for (let j = 0, o = 0; j < ny; j++) {
    const y = box.y + j * step;
    for (let i = 0; i < nx; i++, o++) {
      const x = box.x + i * step;
      let d = distance(x, y, shapes[0]);
      for (let n = 1; n < shapes.length; n++) {
        const e = distance(x, y, shapes[n]);
        if (blend > 0.01) {
          const h = Math.max(blend - Math.abs(d - e), 0) / blend;
          d = Math.min(d, e) - h * h * h * blend / 6;   // cubic smoothing: no kink at the neck
        } else d = Math.min(d, e);
      }
      values[o] = d;
    }
  }
  return { values, nx, ny, step, box };
}

// Outline pieces for the 16 cases of a cell. Edges: 0 top, 1 right, 2 bottom, 3 left. The body is always on the left along the path.
const CELLS: number[][] = [[], [3, 0], [0, 1], [3, 1], [1, 2], [3, 0, 1, 2], [0, 2], [3, 2],
  [2, 3], [2, 0], [0, 1, 2, 3], [2, 1], [1, 3], [1, 0], [0, 3], []];

/** Outline of the field at a level (0 - the edge, -3 - 3 px inside). Returns an SVG path from the top left corner of the field. */
export function contour(field: Field, level = 0): string {
  return contourLoops(field, level).map(toPath).join('');
}
export const toPath = (loop: number[]) => {
  let d = '';
  for (let n = 0; n < loop.length; n += 2) d += (n ? 'L' : 'M') + loop[n].toFixed(2) + ' ' + loop[n + 1].toFixed(2);
  return d + 'Z';
};
/**
 * The Apple shape with continuous corners: the arc does not stop at the straight side but fades into it with a tail (up to 1.53 of the radius).
 * A circle has no tail, the tabs and the "Edit" button do - that is why their ends look softer on an iPhone than a plain capsule.
 */
export function roundLoop({ x, y, w, h, r }: Shape): number[] {
  r = Math.min(r, w / 2, h / 2);
  const A = 0.3774, jx = r * (1 - Math.sin(A)), jy = r * (1 - Math.cos(A)), ex = Math.min(1.528665 * r, w / 2), ey = Math.min(1.528665 * r, h / 2);
  const tail = (end: number, t: number) => {   // from the straight side (end, 0) to the arc (jx, jy)
    const u = 1 - t, c1 = jx + (end - jx) * 0.51, c2 = jx + jy / Math.tan(A);
    return [u * u * u * end + 3 * u * u * t * c1 + 3 * u * t * t * Math.min(c1, c2) + t * t * t * jx, t * t * t * jy];
  };
  const corner: number[][] = [];
  for (let i = 0; i <= 7; i++) corner.push(tail(ex, i / 7));
  for (let i = 1; i < 12; i++) { const a = A + (Math.PI / 2 - 2 * A) * i / 12; corner.push([r * (1 - Math.sin(a)), r * (1 - Math.cos(a))]); }
  for (let i = 7; i >= 0; i--) corner.push(tail(ey, i / 7).reverse());
  const back = [...corner].reverse(), out: number[] = [];
  for (const [a, b] of corner) out.push(x + w - a, y + b);
  for (const [a, b] of back) out.push(x + w - a, y + h - b);
  for (const [a, b] of corner) out.push(x + a, y + h - b);
  for (const [a, b] of back) out.push(x + a, y + b);
  return out;
}
/** The same shape as a string for clip-path. */
export const roundPath = (w: number, h: number, r: number) => `path("${toPath(roundLoop({ x: 0, y: 0, w, h, r }))}")`;
/** The same as points: [x, y, x, y...] for every closed line. The body is on the left along the path. */
export function contourLoops({ values, nx, ny, step }: Field, level = 0): number[][] {
  const next = new Int32Array(nx * ny * 2).fill(-1);
  const starts: number[] = [];
  for (let j = 0; j < ny - 1; j++) {
    for (let i = 0; i < nx - 1; i++) {
      const a = j * nx + i, d = a + nx;
      const code = (values[a] < level ? 1 : 0) | (values[a + 1] < level ? 2 : 0) | (values[d + 1] < level ? 4 : 0) | (values[d] < level ? 8 : 0);
      const cell = CELLS[code];
      for (let n = 0; n < cell.length; n += 2) {
        const from = edge(cell[n], a, d), to = edge(cell[n + 1], a, d);
        next[from] = to;
        starts.push(from);
      }
    }
  }
  const loops: number[][] = [];
  for (const start of starts) {
    if (next[start] < 0) continue;
    const loop: number[] = [];
    let at = start;
    while (at >= 0 && next[at] >= 0) {
      const p = at >> 1, i = p % nx, j = (p - i) / nx, vertical = at & 1, q = vertical ? p + nx : p + 1;
      const t = (level - values[p]) / (values[q] - values[p]);
      loop.push((i + (vertical ? 0 : t)) * step, (j + (vertical ? t : 0)) * step);
      const to = next[at];
      next[at] = -1;
      at = to;
    }
    loops.push(loop);
  }
  return loops;
}
/** Index of a grid edge: even - horizontal, odd - vertical. */
function edge(side: number, a: number, d: number) {
  return side === 0 ? a * 2 : side === 1 ? (a + 1) * 2 + 1 : side === 2 ? d * 2 : a * 2 + 1;
}

export type Optics = {
  /** Width of the rounded edge, px. */
  bezel: number;
  /** Height of the glass above the background, px: the higher it is, the more it bends. */
  thickness: number;
  /** Magnification in the middle: 1 - flat glass, 1.2 - a lens. */
  magnify?: number;
};

const REFRACTION = 1.5;   // glass
const LUT_SIZE = 128;

/** How far the edge pulls the view inwards: the ray falls straight, the surface is convex, the rest is Snell's law. */
export function bezelProfile({ bezel, thickness }: Optics) {
  const lut = new Float32Array(LUT_SIZE + 1);
  for (let n = 0; n <= LUT_SIZE; n++) {
    const u = 1 - Math.max(n / LUT_SIZE, 0.012), u4 = u * u * u * u;
    const height = Math.pow(1 - u4, 0.25), slope = thickness / bezel * u * u * u * Math.pow(1 - u4, -0.75);
    const angle = Math.atan(slope), bent = Math.asin(Math.sin(angle) / REFRACTION);
    lut[n] = (0.35 + 0.65 * height) * thickness * Math.tan(angle - bent);
  }
  return lut;
}

let canvas: HTMLCanvasElement | undefined;

/** Displacement map: red - sideways, green - up and down, the middle of the scale means "leave as is". */
export function displacementMap(field: Field, optics: Optics, lut: Float32Array, scale: number): string {
  const { values, nx, ny, step } = field, { bezel, magnify = 1 } = optics;
  canvas ||= document.createElement('canvas');
  canvas.width = nx; canvas.height = ny;
  const ctx = canvas.getContext('2d', { willReadFrequently: true })!;
  const image = ctx.createImageData(nx, ny), out = image.data;
  const pull = 1 / magnify - 1, cx = (nx - 1) / 2, cy = (ny - 1) / 2, k = 255 / scale;
  for (let j = 0, o = 0; j < ny; j++) {
    for (let i = 0; i < nx; i++, o++) {
      const d = values[o];
      let dx = 0, dy = 0;
      if (d < 1.5) {
        if (pull) { dx = (i - cx) * step * pull; dy = (j - cy) * step * pull; }
        const t = Math.max(-d, 0) / bezel;
        if (t < 1) {
          const gx = values[i < nx - 1 ? o + 1 : o] - values[i ? o - 1 : o];
          const gy = values[j < ny - 1 ? o + nx : o] - values[j ? o - nx : o];
          const len = Math.sqrt(gx * gx + gy * gy) || 1;
          const at = t * LUT_SIZE, n = at | 0, mag = lut[n] + (lut[n + 1] - lut[n]) * (at - n);
          dx = dx * t - gx / len * mag;
          dy = dy * t - gy / len * mag;
        }
      }
      const p = o * 4;
      out[p] = 127.5 + dx * k + 0.5; out[p + 1] = 127.5 + dy * k + 0.5; out[p + 2] = 128; out[p + 3] = 255;
    }
  }
  ctx.putImageData(image, 0, 0);
  return canvas.toDataURL('image/png');
}
