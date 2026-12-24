/** Motion. Everything is exact, without error piling up step by step: the path is the same at 60 Hz, 120 Hz and in frame-by-frame recording. */

export const clamp = (v: number, a = 0, b = 1) => Math.max(a, Math.min(b, v));
export const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
export const smooth = (t: number) => { t = clamp(t); return t * t * (3 - 2 * t); };
/** A part of a common progress: 0 before a, 1 after b. */
export const part = (v: number, a: number, b: number) => clamp((v - a) / (b - a));

export function bezier(u: number, x1: number, y1: number, x2: number, y2: number) {
  let lo = 0, hi = 1, m = u;
  for (let n = 0; n < 26; n++) { m = (lo + hi) / 2; if (3 * (1 - m) ** 2 * m * x1 + 3 * (1 - m) * m * m * x2 + m ** 3 < u) lo = m; else hi = m; }
  return 3 * (1 - m) ** 2 * m * y1 + 3 * (1 - m) * m * m * y2 + m ** 3;
}

export type SpringConfig = { stiffness: number; damping: number };

/** Springs of the project. `native` are the numbers Telegram for iOS uses, the rest are tuned next to it. */
export const SPRINGS = {
  native: { stiffness: 440, damping: 42 },    // no bounce: pages, header
  liquid: { stiffness: 330, damping: 25 },    // slight overshoot: merging and spreading
  lift: { stiffness: 632, damping: 50.3 },    // the lens lifts and lands (Telegram: response 0.25, no bounce)
  touch: { stiffness: 620, damping: 30 },     // response to a touch
};

/** A spring with an exact solution. The target can change on the go: the velocity is kept. */
export class Spring {
  velocity = 0;
  target: number;
  constructor(public value: number, public config: SpringConfig = SPRINGS.native) { this.target = value; }

  get resting() { return Math.abs(this.value - this.target) < 0.0004 * this.unit && Math.abs(this.velocity) < 0.01 * this.unit; }
  /** Order of magnitude: 1 for fractions, 100 for pixels. Only used for the stop threshold. */
  unit = 1;

  to(target: number, config = this.config) { this.target = target; this.config = config; return this; }
  set(value: number) { this.value = this.target = value; this.velocity = 0; return this; }

  step(dt: number) {
    if (this.resting) { this.value = this.target; this.velocity = 0; return this.value; }
    const { stiffness, damping } = this.config;
    const w = Math.sqrt(stiffness), z = damping / (2 * w), x = this.value - this.target, v = this.velocity;
    let nx: number, nv: number;
    if (z < 0.999) {
      const d = w * Math.sqrt(1 - z * z), e = Math.exp(-z * w * dt), c = Math.cos(d * dt), s = Math.sin(d * dt);
      const b = (v + z * w * x) / d;
      nx = e * (x * c + b * s);
      nv = e * ((b * d - z * w * x) * c - (x * d + z * w * b) * s);
    } else {
      const e = Math.exp(-w * dt), b = v + w * x;
      nx = (x + b * dt) * e;
      nv = (b - w * (x + b * dt)) * e;
    }
    this.value = this.target + nx;
    this.velocity = nv;
    return this.value;
  }
}

/** Finger velocity over the last 55 ms, like the system gesture: the last jerk does not spoil the flick. */
export class Tracker {
  private points: [number, number][] = [];
  reset(value: number, time: number) { this.points = [[value, time]]; }
  push(value: number, time: number) {
    this.points.push([value, time]);
    while (this.points.length > 2 && time - this.points[0][1] > 55) this.points.shift();
  }
  /** Units per second. Zero if the finger rested before the release. */
  velocity(now: number) {
    const last = this.points[this.points.length - 1], first = this.points[0];
    if (!last || now - last[1] > 60 || last[1] - first[1] < 4) return 0;
    return (last[0] - first[0]) / (last[1] - first[1]) * 1000;
  }
}

/** Resistance past the edge: the first pixels are almost free, then it gets tighter. */
export const rubber = (over: number, size: number) => (1 - 1 / (Math.abs(over) * 0.55 / size + 1)) * size * Math.sign(over);

const DECAY = 0.998;   // same as UIScrollView.decelerationRate.normal
/** Scrolling with inertia: a flick, an elastic edge, settling at one of the two header positions. */
export class Scroller {
  value = 0;
  velocity = 0;
  max = 0;
  /** The list does not stop between 0 and this number: the header is either open or collapsed. */
  snapRange = 0;
  /** Where the tabs pin to the top: the list does not stop half a step before this point, it goes all the way. */
  pin = -1;
  private mode: 'idle' | 'drag' | 'fling' | 'spring' = 'idle';
  private spring = new Spring(0, SPRINGS.native);
  private raw = 0;

  constructor() { this.spring.unit = 100; }
  get resting() { return this.mode === 'idle'; }

  grab() { this.mode = 'drag'; this.raw = this.value; this.velocity = 0; }
  drag(delta: number) {
    this.raw += delta;
    this.value = this.raw < 0 ? rubber(this.raw, 420) : this.raw > this.max ? this.max + rubber(this.raw - this.max, 420) : this.raw;
  }
  release(velocity: number) {
    this.velocity = velocity;
    const goal = this.value - velocity / 1000 / Math.log(DECAY);
    if (this.value < 0 || this.value > this.max) return this.settle(clamp(this.value, 0, this.max), velocity);
    if (goal <= 0 && this.value < 900) return this.settle(0, velocity);
    if (goal < this.snapRange) return this.settle(goal < this.snapRange * 0.42 ? 0 : this.snapRange, velocity);
    if (goal > this.pin - 32 && goal < this.pin) return this.settle(this.pin, velocity);
    this.mode = Math.abs(velocity) < 12 ? 'idle' : 'fling';
  }
  private settle(target: number, velocity: number) {
    this.spring.value = this.value;
    this.spring.velocity = velocity;
    // A long way is softer, otherwise the spring would outrun the finger.
    this.spring.to(target, Math.abs(target - this.value) > 260 ? { stiffness: 95, damping: 19.5 } : { stiffness: 230, damping: 30 });
    this.mode = 'spring';
  }
  step(dt: number) {
    if (this.mode === 'fling') {
      const k = Math.pow(DECAY, dt * 1000);
      this.value += this.velocity * (k - 1) / Math.log(DECAY) / 1000;
      this.velocity *= k;
      if (this.value < 0 || this.value > this.max) this.settle(clamp(this.value, 0, this.max), this.velocity);
      else if (Math.abs(this.velocity) < 8) this.mode = 'idle';
    } else if (this.mode === 'spring') {
      this.value = this.spring.step(dt);
      if (this.spring.resting) { this.value = this.spring.target; this.mode = 'idle'; }
    }
  }
}
