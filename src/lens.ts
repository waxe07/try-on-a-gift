/**
 * The lens on a bar. Behaves like LiquidLensView in Telegram iOS: lifts in 0.25 s without a bounce, stays exactly
 * under the finger, gets its shape from acceleration (flex.ts), flies to a slot in 0.4 s with the remaining velocity and lands no earlier than 0.22 s after release.
 */
import { LensFlex, Glide } from './flex';
import { Glass } from './glass';
import { clamp, lerp, rubber, Spring, SPRINGS } from './motion';

type Options = {
  /** Slot centres and the width of the backing under each of them. */
  slots: { x: number; w: number }[]; y: number; height: number; selected: number;
  /** How much larger the lifted lens is than the resting one, on each side. */
  lift: number;
};
const HANG = 0.22, MOVE = 0.4;

export class LensBar {
  selected: number;
  offsetY = 0;
  /** Where a slot is on the screen right now. Needed while the bar itself grows or shrinks. */
  place = (x: number) => x;
  alpha = 1;
  x: number;
  readonly o: Options;
  private glass: Glass;
  private raise = new Spring(0, SPRINGS.lift);
  private flex = new LensFlex();
  private glide?: Glide;
  private held = false;
  private raisedFor = 0;
  presence: Spring;

  constructor(parent: Element, o: Options, visible = true) {
    this.o = o;
    this.selected = o.selected;
    this.x = o.slots[o.selected].x;
    this.presence = new Spring(visible ? 1 : 0, SPRINGS.liquid);
    this.glass = new Glass(parent, { blur: 0.12, bezel: 13, thickness: 17, magnify: 1.13, detail: 2, saturate: 1, tint: 'rgba(255,255,255,.03)', shadow: 0.1, rim: 1.15 });
  }

  /** 0 - resting, 1 - lifted. */
  get lift() { return clamp(this.raise.value); }
  /** Fractional slot index: everything that changes together with the lens is derived from it. */
  get index() {
    const s = this.o.slots;
    if (this.x <= s[0].x) return 0;
    for (let i = 1; i < s.length; i++) if (this.x < s[i].x) return i - 1 + (this.x - s[i - 1].x) / (s[i].x - s[i - 1].x);
    return s.length - 1;
  }
  private get width() {
    const s = this.o.slots, i = Math.min(Math.floor(this.index), Math.max(0, s.length - 2));
    return lerp(s[i].w, s[Math.min(i + 1, s.length - 1)].w, this.index - i);
  }
  /** The backing at rest (drawn by the owner of the bar). */
  get rest() {
    const p = Math.max(0, this.presence.value), w = this.width * p, h = this.o.height * p;
    return { x: this.place(this.x) - w / 2, y: this.o.y + this.offsetY - h / 2, w, h };
  }
  get rect() {
    const { rest } = this, grow = this.o.lift * 2 * this.raise.value, f = this.flex;
    const w = (rest.w + grow) * f.sx, h = (rest.h + grow) * f.sy, cx = this.place(this.x) + f.dx * f.sx;
    return { x: cx - w / 2, y: this.o.y + this.offsetY - h / 2, w, h };
  }
  get resting() { return !this.held && !this.glide && this.raise.resting && this.presence.resting && this.flex.settled; }

  show(visible: boolean) { this.presence.to(visible ? 1 : 0, visible ? SPRINGS.liquid : { stiffness: 700, damping: 52 }); }
  grab(x: number) { this.held = true; this.glide = undefined; this.raisedFor = 0; this.raise.to(1); this.start = x - this.x; this.drag(x); }
  private start = 0;
  drag(x: number) {
    const s = this.o.slots, a = s[0].x, b = s[s.length - 1].x;
    this.goal = x < a ? a + rubber(x - a, 26) : x > b ? b + rubber(x - b, 26) : x;
  }
  private goal = 0;
  /** A flick carries the lens further: the slot is chosen by the point it would reach on its own. */
  release(velocity: number, moved: boolean) {
    this.held = false;
    const v = moved ? clamp(velocity, -3000, 3000) : 0, goal = this.goal + v * 0.16, s = this.o.slots;
    this.selected = s.reduce((best, c, i) => (Math.abs(c.x - goal) < Math.abs(s[best].x - goal) ? i : best), 0);
    this.glide = new Glide(this.x, s[this.selected].x, MOVE, v);
    return this.selected;
  }

  /** The finger went across the bar: the selection stays, the lens returns to its place. */
  cancel() { this.held = false; this.glide = new Glide(this.x, this.o.slots[this.selected].x, MOVE, 0); }

  step(dt: number) {
    this.raisedFor += dt;
    if (this.held) {
      // Not grabbed by the centre: during the first frames the lens slides under the finger, then stays exactly on it.
      this.start *= Math.exp(-dt * 26);
      this.x = this.goal - this.start;
    } else if (this.glide) {
      this.x = this.glide.step(dt);
      if (this.glide.done) this.glide = undefined;
    }
    if (!this.held && this.raise.target === 1 && this.raisedFor > HANG && !this.glide) this.raise.to(0);
    this.raise.step(dt);
    this.presence.step(dt);
    this.flex.step(this.x, this.width + this.o.lift * 2, this.o.height + this.o.lift * 2, this.raise.target === 1, dt);
  }
  draw() {
    const r = this.rect, amount = clamp(this.lift * 1.4) * this.alpha * clamp(this.presence.value * 2);
    const visible = amount > 0.01 && r.w > 6 && r.h > 6;
    this.glass.fade(visible ? amount : 0);
    if (visible) this.glass.setShape({ ...r, r: Math.min(r.w, r.h) / 2 });
  }
}
