/**
 * How the lens stretches while it moves. Ported from Telegram iOS: LiquidLensFlex.swift, LiquidLensMotionPlan.swift (GPL-2.0),
 * which follow the system lens of iOS 27. The shape is driven not by speed but by acceleration and braking:
 * it speeds up - stretches along the path and gets thinner, it slows down - the other way round. The front edge holds its place, the back edge catches up.
 */
import { bezier, clamp } from './motion';

const lerp = (t: number, a: number, b: number) => (1 - t) * a + t * b;
const softClamp = (v: number, lo: number, hi: number) => {
  const reach = (hi - lo) / 3;
  if (reach <= 0) return clamp(v, lo, hi);
  if (v < lo) return lo + reach * Math.tanh(0.55 * (v - lo) / reach);
  if (v > hi) return hi + reach * Math.tanh(0.55 * (v - hi) / reach);
  return v;
};

function spec(w: number, h: number) {
  const f = clamp((Math.min(w, h) - 37) / 33);
  return {
    points: lerp(f, 10, 100), min: lerp(f, 0.9, 0.75), max: lerp(f, 1.1, 1.15), norm: lerp(f, 2000, 2500),
    response: lerp(f, 0.444, 0.5), damping: lerp(f, 0.56, 1), trackingDamping: lerp(f, 0.56, 0.9),
  };
}

export class LensFlex {
  sx = 1; sy = 1; dx = 0;
  private vsx = 0; private vsy = 0; private vdx = 0;
  private pos?: number; private vel = 0; private acc = 0; private hasV = false; private hasA = false;

  get settled() {
    return Math.abs(this.sx - 1) < 5e-4 && Math.abs(this.sy - 1) < 5e-4 && Math.abs(this.dx) < 0.01
      && Math.abs(this.vsx) < 5e-3 && Math.abs(this.vsy) < 5e-3 && Math.abs(this.vdx) < 0.1;
  }
  step(x: number, w: number, h: number, active: boolean, dt: number) {
    const s = spec(w, h);
    let tx = 1, ty = 1, td = 0;
    if (active) {
      this.track(x, dt);
      const n = this.acc / s.norm;
      const range = (d: number): [number, number] => [Math.max(s.min, (d - s.points) / d), Math.min((d + s.points) / d, s.max)];
      const [x0, x1] = range(w), [y0, y1] = range(h);
      tx = softClamp(lerp(n, 1, x1), x0, x1);
      td = (1 - tx) * 0.5 * w * Math.sign(this.vel);
      ty = softClamp(lerp(n, 1, y0), y0, y1);
    } else { this.pos = undefined; this.hasV = this.hasA = false; this.vel = this.acc = 0; }
    const zeta = active ? s.trackingDamping : s.damping, k = (2 * Math.PI / s.response) ** 2, c = 4 * Math.PI * zeta / s.response;
    for (let left = Math.min(dt, 0.1); left > 0;) {
      const q = Math.min(left, 1 / 480);
      left -= q;
      this.vsx += (-k * (this.sx - tx) - c * this.vsx) * q; this.sx += this.vsx * q;
      this.vsy += (-k * (this.sy - ty) - c * this.vsy) * q; this.sy += this.vsy * q;
      this.vdx += (-k * (this.dx - td) - c * this.vdx) * q; this.dx += this.vdx * q;
    }
  }
  private track(x: number, dt: number) {
    if (this.pos === undefined) { this.pos = x; return; }
    if (dt <= 0) return;
    const w = 1 - Math.pow(0.7, dt * 120), p = lerp(w, this.pos, x), sv = (p - this.pos) / dt;
    const v = this.hasV ? lerp(w, this.vel, sv) : sv, sa = (Math.abs(v) - Math.abs(this.vel)) / dt;
    this.acc = this.hasA ? lerp(w, this.acc, sa) : sa;
    this.pos = p; this.vel = v; this.hasV = this.hasA = true;
  }
}

/** Flight of the lens to its slot in a given time: the Telegram curve plus the remaining finger velocity, which fades out exactly by the end. */
export class Glide {
  private t = 0;
  constructor(private from: number, readonly to: number, private duration: number, velocity: number) {
    this.carried = velocity - (to - from) * (0.7 / 0.38) / duration;
    this.decay = 7 / duration;
  }
  private carried: number;
  private decay: number;
  get done() { return this.t >= this.duration; }
  step(dt: number) {
    this.t += dt;
    if (this.done) return this.to;
    const { t, duration: d, decay: w } = this, end = d * Math.exp(-w * d), slope = Math.exp(-w * d) * (1 - w * d);
    const a = (3 * end - slope * d) / (d * d), b = (slope - 2 * end / d) / (d * d);
    return this.from + (this.to - this.from) * bezier(t / d, 0.38, 0.7, 0.125, 1) + this.carried * (t * Math.exp(-w * t) - (a * t * t + b * t * t * t));
  }
}
