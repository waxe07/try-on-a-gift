/**
 * A Telegram iOS profile and "Try on a gift": tap the gift next to the name - a strip of glass with your gifts flows out of it,
 * drag the lens - the cover takes the backdrop and the symbol of the gift under it right away.
 *
 * Screen metrics, the collapsing header, the symbol pattern and the lens motion follow the Telegram iOS sources (4334a02, 30.11.2026), screen 402 x 874.
 * Everything on the screen is derived from a few numbers: scroll, two lenses, the strip, the drop, the button merge.
 */
import avatarUrl from '../assets/avatar.webp';
import channelUrl from '../assets/channel.webp';
import { mix, oklab, overCover, secondary } from './color';
import { GRID, STRIP, type Gift } from './gifts';
import { Glass, settled } from './glass';
import { ICONS } from './icons';
import { LensBar } from './lens';
import { buildField, contour, roundPath, type Shape } from './liquid';
import { bezier, clamp, lerp, part, Scroller, smooth, Spring, SPRINGS, Tracker } from './motion';

const W = 402, H = 874, NAV = 114;                       // status bar 54 and button bar 60
const HEAD = 293, STRIP_ROOM = 66;                       // header with the music line, and the room the strip adds to it
const AVATAR = { x: W / 2, y: 126, r: 50 }, NAME_Y = 201.5, STATUS_Y = 229;
const COLLAPSE = NAME_Y - 70;                            // over this scroll distance the name reaches the top and shrinks to 0.6
const COVER_END = 124;                                   // here the coloured cover fades out
const ISLAND: Shape = { x: 138, y: 14, w: 126, h: 37, r: 18.5 };
const TRY = { x: 16, y: 253, w: 370, h: 60 };
const TABS = { y: 600, h: 40, pin: NAV + 10 };
const CARD = (W - 32 - 20) / 3, STEP = CARD + 10, GRID_Y = 105, POSTS_Y = 56;
const LAB = STRIP.map(({ backdrop: b }) => ({ center: oklab(b.center), edge: oklab(b.edge), pattern: oklab(b.pattern), text: oklab(secondary(b.center)), glass: oklab(overCover(b.center, b.edge)) }));

if (/iPhone|iPad|Macintosh/.test(navigator.userAgent)) document.body.classList.add('apple');
const phone = document.getElementById('phone')!;
const el = (cls: string, html = '', parent: Element = phone) => {
  const node = document.createElement('div');
  node.className = cls;
  node.innerHTML = html;
  parent.append(node);
  return node;
};
const move = (node: HTMLElement, x: number, y: number, scale = 1) => { node.style.transform = `translate(${x.toFixed(2)}px,${y.toFixed(2)}px) scale(${scale.toFixed(4)})`; };
const loadImage = (src: string) => new Promise<HTMLImageElement>((resolve, reject) => {
  const image = new Image();
  image.onload = () => resolve(image);
  image.onerror = reject;
  image.src = src;
});

// ---------- markup ----------
const header = el('header');
const headerBg = el('header-bg', '', header);
const patternCanvas = header.appendChild(document.createElement('canvas'));
el('music', `${ICONS.audio}<b>Terminal C</b><span>MACAN</span>${ICONS.arrow}`, header);
const music = header.lastElementChild as HTMLElement;
const list = el('list');
const pages = el('pages');
const at = (node: HTMLElement, top: number) => { node.style.top = `${top}px`; return node; };
at(el('note', '<span>КАНАЛ</span><span>181 подписчик</span>', list), HEAD + 24.6);
at(el('card channel', `<img src="${channelUrl}" alt=""><b>waxe</b><time>22.11</time><p>была не была кто тут жив и здоров<br>накидайте идей на концепт любого…</p>`, list), HEAD + 45);
at(el('card', `<div class="row link"><small>имя пользователя</small>@waxe07${ICONS.qr}</div><div class="row"><small>день рождения</small>7 янв</div>`, list), HEAD + 153);
const posts = el('page', '', pages), gifts = el('page', '', pages);
buildGifts();
buildPosts();
const edgeTop = el('edge top');
el('edge bottom');
const send = el('send', 'Отправить подарки друзьям');
const goo = el('', '<svg class="goo"><path fill="#000"/></svg>').firstElementChild as SVGElement;
const gooPath = goo.firstElementChild!;
const avatar = el('avatar', `<img src="${avatarUrl}" alt="">`);
const avatarImage = avatar.firstElementChild as HTMLElement;
const name = el('name', `<span>waxe</span><img alt="">`);
const badge = name.querySelector('img')!;
/** The previous gift next to the name: leaves while the new one grows in its place. */
const badgeGone = document.createElement('img');
badgeGone.alt = '';
badgeGone.style.position = 'absolute';
name.append(badgeGone);
const status = el('status', `<span class="level">${ICONS.level}</span><span>в сети</span>`);
const count = el('status count', '<span>84 подарка</span><span>15 публикаций</span>');

/** Regular dark glass: gives #242424 over black, as on an iPhone. */
const PANEL = 'rgb(72 72 72 / .5)';
const tabsGlass = new Glass(phone, { blur: 3.5, bezel: 16, thickness: 20, tint: PANEL, saturate: 1.25, shadow: 0.1 });
const tabPill = el('pill');
const tabRow = el('tabs');
const tabNodes = ['Публикации', `Подарки<i>${GRID.slice(0, 3).map((g) => `<img src="${g.image}" alt="">`).join('')}</i>`].map((t) => el('tab', t, tabRow));
const tabWidths = tabNodes.map((n) => Math.ceil(n.offsetWidth) + 32);
const tabsWidth = tabWidths[0] + tabWidths[1] + 6, tabsX = (W - tabsWidth) / 2;
const tabSlots = tabNodes.map((n, i) => {
  const x = tabsX + 3 + (i ? tabWidths[0] : 0);
  n.style.left = `${x}px`; n.style.width = `${tabWidths[i]}px`;
  return { x: x + tabWidths[i] / 2, w: tabWidths[i] };
});
const tabLens = new LensBar(phone, { slots: tabSlots, y: TABS.y + TABS.h / 2, height: 34, selected: 1, lift: 6 });

const tryGlass = new Glass(phone, { blur: 2.5, bezel: 17, thickness: 22, side: 0.42, rim: 1.15, saturate: 1.08, shadow: 0.08 });
const tryPill = el('pill soft');
const ink = el('ink');
const tries = STRIP.map((g) => { const n = document.createElement('img'); n.className = 'try'; n.src = g.image; ink.append(n); return n; });
const tryLens = new LensBar(phone, {
  slots: STRIP.map((_, i) => ({ x: TRY.x + 31 + i * (TRY.w - 62) / 6, w: 50 })), y: TRY.y + TRY.h / 2, height: 50, selected: 0, lift: 8,
}, false);

const buttonGlass = () => new Glass(phone, { blur: 2.2, bezel: 14, thickness: 17, detail: 2, saturate: 1.1, shadow: 0.08 });
const backGlass = buttonGlass(), rightGlass = buttonGlass();
const button = (html: string, width = 44) => {
  const label = el('btn', `<span>${html}</span>`), w = width || Math.ceil((label.firstElementChild as HTMLElement).offsetWidth) + 24;
  label.style.width = `${w}px`;
  return { x: 16, w, label, press: new Spring(0, SPRINGS.touch) };
};
const back = button(ICONS.back), story = button(ICONS.story), edit = button('Изм.', 0), sort = button(ICONS.sort), more = button(ICONS.more);
edit.label.classList.add('text');
edit.x = W - 16 - edit.w; story.x = edit.x - 12 - 44; sort.x = more.x = W - 60;
const buttons = [back, story, edit];
const RIGHT = { x: story.x - 14, y: 46, w: W - story.x + 14, h: 80 };
el('clock', '9:41');
el('system', ICONS.system);

// The cards and the bottom button have the same continuous corners as on an iPhone.
for (const [q, r] of [['.card', 26], ['.gift canvas', 16], ['.send', 26], ['.chips .on', 17]] as const) {
  document.querySelectorAll<HTMLElement>(q).forEach((n) => { n.style.clipPath = roundPath(n.offsetWidth, n.offsetHeight, r); });
}

// ---------- state ----------
const scroll = new Scroller();
scroll.max = TABS.y + GRID_Y + Math.ceil(GRID.length / 3) * STEP + 88 - H;
scroll.snapRange = 200;
let open = false;
const room = new Spring(0, SPRINGS.native);              // the header makes room
const fall = new Spring(0, SPRINGS.liquid);              // the drop falls out of the gift
const spread = new Spring(0, SPRINGS.liquid);            // and spreads into the strip
const pops = STRIP.map(() => new Spring(0, SPRINGS.liquid));
const beat = new Spring(0, { stiffness: 380, damping: 17 }); // kick of the gift next to the name when it changes
const pressRose = new Spring(0, SPRINGS.touch);
const cover = new Spring(0, { stiffness: 700, damping: 53 });  // 0 - coloured cover, 1 - regular dark one
const swap = new Spring(0, SPRINGS.liquid);              // profile buttons merge into the single button of the tab
const change = new Spring(1, { stiffness: 520, damping: 46 }); // gift next to the name: 0 - the previous one, 1 - the new one
const springs = () => [room, fall, spread, beat, change, pressRose, cover, swap, ...pops, ...buttons.map((b) => b.press)];
const later: { at: number; run: () => void }[] = [];
const wave = { at: -9, from: 0, to: 0 };
let clock = 0, shown = 0;
const symbols: (HTMLImageElement | undefined)[] = STRIP.map(() => undefined);
STRIP.forEach((g, i) => loadImage(g.symbol).then((image) => { symbols[i] = image; patternKey = ''; wake(); }));
badge.src = STRIP[0].image;

const after = (seconds: number, run: () => void) => later.push({ at: clock + seconds, run });
function toggle(next: boolean) {
  if (next === open) return;
  open = next;
  later.length = 0;
  const center = tryLens.selected;
  if (next) {
    room.to(1, SPRINGS.native);
    fall.to(1, { stiffness: 300, damping: 26 });
    after(0.07, () => spread.to(1, { stiffness: 250, damping: 23 }));
    // Gifts appear behind the edge of the strip: the further from the drop, the later.
    pops.forEach((p, i) => after(0.1 + Math.abs(tryLens.o.slots[i].x - anchorX) * 0.0005, () => p.to(1, { stiffness: 260, damping: 24 })));
    after(0.3, () => tryLens.show(true));
  } else {
    tryLens.show(false);
    pops.forEach((p, i) => after((6 - Math.abs(i - center)) * 0.008, () => p.to(0, { stiffness: 640, damping: 48 })));
    after(0.05, () => spread.to(0, { stiffness: 330, damping: 34 }));
    after(0.14, () => fall.to(0, { stiffness: 300, damping: 32 }));
    after(0.1, () => room.to(0, SPRINGS.native));
    after(0.34, () => { beat.velocity += 5; });
  }
}

// ---------- frame ----------
/** How close the tabs are to the top: 0 - far away, 1 - pinned. Changes over the last 32 points. */
const paneReveal = () => 1 - clamp((TABS.y - TABS.pin + STRIP_ROOM * room.value - scroll.value) / 32);

function frame(dt: number) {
  clock += dt;
  for (let i = later.length - 1; i >= 0; i--) if (later[i].at <= clock) later.splice(i, 1)[0].run();
  scroll.pin = TABS.y - TABS.pin + STRIP_ROOM * room.value;
  scroll.step(dt);
  for (const s of springs()) s.step(dt);
  tryLens.step(dt);
  tabLens.step(dt);
  cover.to(scroll.value > COVER_END ? 1 : 0);
  const pinned = paneReveal();
  if (pinned >= 1) swap.to(1); else if (pinned < 0.5) swap.to(0);
  const now = Math.round(tryLens.index);
  if (now !== shown) {
    wave.at = clock; wave.from = shown; wave.to = now; shown = now;
    badgeGone.src = badge.src; badgeGone.style.left = `${badge.offsetLeft}px`; badgeGone.style.top = `${badge.offsetTop}px`;
    badge.src = STRIP[now].image;
    change.value = 0; change.to(1);
    beat.velocity = 6;
    navigator.vibrate?.(4);
  }
  draw();
}

function draw() {
  const s = scroll.value, pull = Math.max(0, -s), up = Math.max(0, s), extra = STRIP_ROOM * room.value, plain = clamp(cover.value), reveal = paneReveal();
  const colors = currentColors(), cy = AVATAR.y + pull;

  move(header, 0, -up);
  header.style.height = `${HEAD + extra + pull}px`;
  header.style.opacity = String(1 - plain);
  headerBg.style.background = `radial-gradient(ellipse 201px 127px at 50% ${cy.toFixed(1)}px,${colors.center},${colors.edge})`;
  drawPattern(cy, up, HEAD + extra + pull, colors.pattern);
  music.style.color = `color-mix(in srgb, ${colors.text} 55%, #fff)`;
  move(list, 0, extra - s);
  edgeTop.style.opacity = String(plain);
  move(edgeTop, 0, -50 * (1 - reveal));

  // The avatar goes into the island as a drop: it moves with the list and shrinks, the neck stretches until it is gone.
  const p = part(up, 0, 100), r = lerp(AVATAR.r + pull * 0.08, 15, Math.pow(p, 1.35)), ay = Math.max(ISLAND.y + ISLAND.h / 2, cy - up);
  move(avatar, AVATAR.x - r, ay - r, r / AVATAR.r);
  const melt = part(p, 0.66, 0.97);
  avatarImage.style.opacity = String(1 - melt);
  avatarImage.style.filter = melt > 0 ? `blur(${(melt * 9).toFixed(1)}px)` : '';
  avatar.style.visibility = p > 0.99 ? 'hidden' : '';
  const shapes: Shape[] = [ISLAND];
  if (p > 0.02 && p < 0.995) shapes.push({ x: AVATAR.x - r, y: ay - r, w: r * 2, h: r * 2, r });
  gooPath.setAttribute('d', contour(buildField(shapes, 46 * part(p, 0.28, 0.6) * (1 - part(p, 0.9, 1)), { x: 0, y: 0, w: W, h: 220 }, 1.5)));

  // The name and the line under it gather into two lines between the buttons: scale 0.6 and 0.8.
  const k = part(up, 0, COLLAPSE), lift = pull - Math.min(up, COLLAPSE), line = STATUS_Y + lift - 2 * k - 15;
  move(name, 0, NAME_Y + lift + 7 * k - 17, lerp(1, 0.6, k));
  const fresh = clamp(change.value);
  badge.style.transform = `scale(${((0.55 + 0.45 * fresh) * (1 + beat.value * 0.55) - pressRose.value * 0.12).toFixed(3)})`;
  badge.style.opacity = String(part(fresh, 0, 0.7));
  badgeGone.style.opacity = String(1 - part(fresh, 0.1, 0.8));
  badgeGone.style.transform = `scale(${(1 - 0.35 * fresh).toFixed(3)})`;
  badgeGone.style.visibility = fresh > 0.98 ? 'hidden' : '';
  move(status, 0, line, lerp(1, 0.8, k));
  move(count, 9.5, line + (1 - reveal) * 5, lerp(1, 0.8, k));
  status.style.opacity = String(1 - part(reveal, 0, 0.5)); count.style.opacity = String(part(reveal, 0.5, 1));
  status.style.color = plain > 0.5 ? '#98989e' : colors.text;
  status.classList.toggle('plain', plain > 0.5);
  (count.lastElementChild as HTMLElement).style.opacity = String(1 - part(tabLens.index, 0.1, 0.5));
  (count.firstElementChild as HTMLElement).style.opacity = String(part(tabLens.index, 0.5, 0.9));

  drawTry(up, pull);
  drawTabs(s, extra);
  drawButtons(plain, colors.glass);
}

/** Glass of the buttons: darker than the edge of a coloured cover, regular dark over the list. */
function drawButtons(plain: number, cover: string) {
  const tint = `color-mix(in srgb, ${cover.replace(')', ' / .92)')} ${((1 - plain) * 100).toFixed(1)}%, ${PANEL})`;
  tryGlass.tint = `color-mix(in srgb, color-mix(in srgb, ${cover} 86%, #fff) 62%, transparent)`;
  const grown = (x: number, w: number, press: number): Shape => ({ x: x - press * 2.5, y: 64 - press * 2.5, w: w + press * 5, h: 44 + press * 5, r: 22 + press * 2.5 });
  const b = back.press.value;
  backGlass.tint = rightGlass.tint = tint;
  backGlass.setShape(grown(back.x, back.w, b));
  backGlass.glow(back.x + 22, 80, b * 0.7);
  move(back.label, back.x, 64, 1 + b * 0.06);

  // Tabs are pinned: "Story" and "Edit" merge like drops into one button, as the page buttons do in Telegram.
  const q = clamp(swap.value, 0, 1.06), e = edit.press.value, t = story.press.value, w = lerp(edit.w, 44, q);
  const shapes = [grown(W - 16 - w, w, e)];
  if (q < 0.97) shapes.push(grown(lerp(story.x, W - 60, q), 44, t));
  rightGlass.setShapes(shapes, q > 0.01 && q < 0.97 ? 18 * Math.sin(Math.PI * q) : 0, RIGHT);
  rightGlass.glow(e > t ? W - 16 - w / 2 : story.x + 22, 80, Math.max(e, t) * 0.7);
  move(edit.label, edit.x + (edit.w - 44) / 2 * q, 64, (1 + e * 0.06) * lerp(1, 0.7, clamp(q)));
  move(story.label, lerp(story.x, W - 60, q), 64, (1 + t * 0.06) * lerp(1, 0.7, clamp(q)));
  edit.label.style.opacity = story.label.style.opacity = String(1 - part(q, 0, 0.45));
  const page = part(tabLens.index, 0.3, 0.7), shownIcon = part(q, 0.5, 1);
  move(sort.label, sort.x, 64, (1 + e * 0.06) * lerp(0.7, 1, shownIcon)); move(more.label, more.x, 64, (1 + e * 0.06) * lerp(0.7, 1, shownIcon));
  sort.label.style.opacity = String(shownIcon * page); more.label.style.opacity = String(shownIcon * (1 - page));
}

const phoneScale = () => (window as any).__scale || 1;
const roseX = () => {
  const box = badge.getBoundingClientRect(), base = phone.getBoundingClientRect();
  return (box.left + box.width / 2 - base.left) / phoneScale();
};

function drawTry(up: number, pull: number) {
  const f = fall.value, w = spread.value, alpha = clamp(part(f, 0.01, 0.1)) * (1 - part(up, 10, 70)), y0 = pull - up;
  tryGlass.fade(alpha);
  ink.style.visibility = tryPill.style.visibility = alpha > 0.004 ? '' : 'hidden';
  if (alpha <= 0.004) { tryLens.alpha = 0; tryLens.draw(); return; }
  const from = anchorX, cx = lerp(from, W / 2, clamp(w, 0, 1.02)), cy = lerp(NAME_Y, TRY.y + TRY.h / 2, f);
  // Volume does not come from nowhere: the falling drop is stretched downwards, the spreading one is thinner.
  const drop = Math.sin(Math.PI * clamp(f)) * (1 - clamp(w)), width = lerp(34, TRY.w, Math.max(0, w)) - drop * 5, height = lerp(34, TRY.h, clamp(f * 0.3 + w * 0.7, 0, 1.03)) + drop * 12 - Math.sin(Math.PI * clamp(w)) * 6;
  const shapes: Shape[] = [{ x: cx - width / 2, y: cy - height / 2 + y0, w: width, h: height, r: height / 2 }];
  const hold = 16 * (1 - part(f, 0.3, 0.72));
  if (hold > 0.5 && f < 0.98) shapes.unshift({ x: from - hold, y: NAME_Y - hold + y0, w: hold * 2, h: hold * 2, r: hold });
  tryGlass.setShapes(shapes, shapes.length > 1 ? 30 * Math.sin(Math.PI * clamp(f * 0.9 + 0.08)) : 0, { x: 0, y: 172 + y0, w: W, h: 158 });

  // Gifts are tied to the strip itself: they spread and gather with it and can never leave its edges.
  const slots = tryLens.o.slots, room = Math.max(0, (width - 62) / (TRY.w - 62));
  const place = tryLens.place = (x: number) => cx + (x - W / 2) * room;
  tries.forEach((node, i) => {
    const t = Math.max(0, pops[i].value);
    move(node, place(slots[i].x), cy + y0, t * Math.min(1, 0.4 + 0.6 * room));
    node.style.opacity = String(clamp(t * 1.8) * part(room, 0.08, 0.5) * alpha);
  });
  const rest = tryLens.rest;
  tryLens.offsetY = cy + y0 - (TRY.y + TRY.h / 2); tryLens.alpha = alpha * part(room, 0.08, 0.5);
  tryPill.style.width = `${rest.w}px`; tryPill.style.height = `${rest.h}px`;
  move(tryPill, rest.x, rest.y);
  tryPill.style.opacity = String((1 - tryLens.lift) * tryLens.alpha * clamp(tryLens.presence.value));
  tryLens.draw();
}

function drawTabs(s: number, extra: number) {
  const y = Math.max(TABS.pin, TABS.y + extra - s), index = tabLens.index;
  tabsGlass.setShape({ x: tabsX, y, w: tabsWidth, h: TABS.h, r: TABS.h / 2 });
  move(tabRow, 0, y);
  tabLens.offsetY = y - TABS.y;
  const rest = tabLens.rest;
  tabPill.style.width = `${rest.w}px`; tabPill.style.height = `${rest.h}px`; tabPill.style.clipPath = roundPath(rest.w, rest.h, rest.h / 2);
  move(tabPill, rest.x, rest.y);
  tabPill.style.opacity = String(1 - tabLens.lift);
  tabLens.draw();
  // Pages follow the lens: one number for the bar and for the content.
  const top = TABS.y + extra - s;
  move(posts, -index * W, top);
  move(gifts, (1 - index) * W, top);
  posts.style.visibility = index > 0.998 ? 'hidden' : '';
  gifts.style.visibility = index < 0.002 ? 'hidden' : '';
  move(send, 0, (1 - smooth(index)) * 96);
}

function currentColors() {
  const f = clamp(tryLens.index, 0, STRIP.length - 1), i = Math.min(Math.floor(f), STRIP.length - 2), t = smooth(part(f - i, 0.12, 0.88));
  const a = LAB[i], b = LAB[i + 1];
  return { center: mix(a.center, b.center, t), edge: mix(a.edge, b.edge, t), pattern: mix(a.pattern, b.pattern, t), text: mix(a.text, b.text, t), glass: mix(a.glass, b.glass, t) };
}

// ---------- symbol pattern ----------
/** Layout and collapse as in PeerInfoCoverComponent: 5 rows of 6 symbols, the ones closer to the avatar hide first. */
/** Symbol sizes come from the same generator, LokiRng(123, 0, 0). */
const ICON_SIZES = [24, 18, 24, 19, 25, 22, 20, 20, 20, 25, 19, 18, 18, 18, 20, 18, 22, 18, 22, 24, 21, 18, 22, 23, 20, 18, 23, 20, 19, 22];
const ICON_ROWS = 5, ICONS_IN_ROW = 6;
const PATTERN = Array.from({ length: ICON_ROWS * ICONS_IN_ROW }, (_, n) => {
  const row = Math.floor(n / ICONS_IN_ROW), i = n % ICONS_IN_ROW;
  return { distance: 72 + row * 28, angle: -Math.PI / 2 + (i + (row % 2 ? 0.5 : 0)) * Math.PI / 3, size: ICON_SIZES[n] };
});
function hidden(fraction: number, t: number) {
  const window = 0.8, position = (1 - fraction) * -window + fraction;
  return 1 - bezier(clamp(t - position, 0, window) / window, 0.6, 0, 0.4, 1);
}

let patternKey = '';
function drawPattern(cy: number, up: number, height: number, color: string) {
  const age = clock - wave.at, waving = age < 1;
  const key = `${cy.toFixed(1)}|${up.toFixed(1)}|${height.toFixed(1)}|${color}|${waving ? age.toFixed(3) : ''}|${shown}`;
  if (key === patternKey || !symbols[shown] || up > HEAD) return;
  patternKey = key;
  const dpr = Math.min(4, (window.devicePixelRatio || 1) * phoneScale());
  const w = Math.round(W * dpr), h = Math.round(height * dpr);
  if (patternCanvas.width !== w || patternCanvas.height !== h) { patternCanvas.width = w; patternCanvas.height = h; }
  patternCanvas.style.height = `${height}px`;
  const ctx = patternCanvas.getContext('2d')!;
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.globalCompositeOperation = 'source-over';
  ctx.clearRect(0, 0, w, h);
  ctx.scale(dpr, dpr);
  const fraction = part(up, 0, COLLAPSE) * 1.6;
  for (const it of PATTERN) {
    const gone = hidden(fraction, clamp(it.distance / 144)), distance = it.distance * (1 - gone) + 20 * gone;
    const dx = Math.cos(it.angle) * distance, dy = Math.sin(it.angle) * distance;
    // The crest of the wave runs from the avatar: a symbol shrinks as the old one and grows as the new one.
    const front = waving ? (age * 470 - it.distance + 40) / 70 : 9, flip = clamp(front), swap = Math.abs(Math.cos(Math.PI * flip)), bump = Math.sin(Math.PI * clamp(front - 0.5)) * 0.22;
    const image = symbols[flip < 0.5 ? wave.from : shown] || symbols[shown]!, size = it.size * (0.25 + 0.75 * swap + bump);
    const reach = Math.hypot(dx / 190, dy / 127);
    ctx.globalAlpha = clamp(0.8 * 0.72 * (1 - reach * 0.86)) * (1 - gone) * (0.4 + 0.6 * swap);
    ctx.drawImage(image, W / 2 + dx - size / 2, cy + dy - size / 2, size, size);
  }
  ctx.globalAlpha = 1;
  ctx.globalCompositeOperation = 'source-in';
  ctx.fillStyle = color;
  ctx.fillRect(0, 0, W, height);
}

// ---------- pages ----------
function backdropCanvas(canvas: HTMLCanvasElement, w: number, h: number, gift: Gift, symbol?: HTMLImageElement, layout: 'card' | 'post' = 'card') {
  const q = 3, ctx = canvas.getContext('2d')!, b = gift.backdrop;
  canvas.width = w * q; canvas.height = h * q;
  ctx.scale(q, q);
  const fill = ctx.createRadialGradient(w / 2, h * 0.46, 3, w / 2, h / 2, Math.max(w, h) * 0.68);
  fill.addColorStop(0, b.center); fill.addColorStop(1, b.edge);
  ctx.fillStyle = fill; ctx.fillRect(0, 0, w, h);
  if (!symbol) return ctx;
  const layer = document.createElement('canvas');
  layer.width = w * q; layer.height = h * q;
  const c = layer.getContext('2d')!;
  c.scale(q, q);
  for (let n = 0; n < 14; n++) {
    const inner = n < 6, a = (inner ? n / 6 : (n - 6) / 8) * Math.PI * 2 + (inner ? 0.52 : 0.2), rad = (inner ? 0.33 : 0.5) * Math.max(w, h) * (layout === 'post' ? 1.05 : 1), size = inner ? 15 : 12.5;
    c.globalAlpha = inner ? 0.34 : 0.22;
    c.drawImage(symbol, w / 2 + Math.cos(a) * rad - size / 2, h / 2 + Math.sin(a) * rad - size / 2, size, size);
  }
  c.globalAlpha = 1; c.globalCompositeOperation = 'source-in'; c.fillStyle = b.pattern; c.fillRect(0, 0, w, h);
  ctx.drawImage(layer, 0, 0, w, h);
  return ctx;
}
function buildGifts() {
  const chip = (g?: Gift, text = '', on = false) => `<span class="${on ? 'on' : ''}">${g ? `<img src="${g.image}" alt="">` : ''}${text}</span>`;
  el('chips', chip(undefined, 'Все подарки', true) + chip(GRID[1], 'Крафт') + chip(GRID[2], 'Друзья'), gifts);
  GRID.forEach((gift, i) => {
    const g = el('gift', `<canvas></canvas><img src="${gift.image}" alt=""><svg width="58" height="58" viewBox="0 0 58 58"><path fill="${ribbonColor(gift.backdrop.edge)}" d="${ICONS.ribbon}"/></svg><b>#${gift.number}</b>`, gifts);
    g.style.left = `${16 + (i % 3) * STEP}px`;
    g.style.top = `${GRID_Y + Math.floor(i / 3) * STEP}px`;
    const canvas = g.querySelector('canvas')!;
    backdropCanvas(canvas, CARD, CARD, gift);
    loadImage(gift.symbol).then((symbol) => backdropCanvas(canvas, CARD, CARD, gift, symbol));
  });
}
/** Ribbon colour: the backdrop edge, more saturated and darker - withMultiplied(0.97, 1.45, 0.89) from GiftItemComponent. */
function ribbonColor(hex: string) {
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255), max = Math.max(r, g, b), d = max - Math.min(r, g, b);
  const hue = d ? (max === r ? ((g - b) / d + 6) % 6 : max === g ? (b - r) / d + 2 : (r - g) / d + 4) * 60 * 0.97 : 0;
  const sat = Math.min(1, (max ? d / max : 0) * 1.45), val = max * 0.89, c = val * sat, light = val - c / 2;
  return `hsl(${hue} ${(light && light < 1 ? c / (1 - Math.abs(2 * light - 1)) * 100 : 0).toFixed(1)}% ${(light * 100).toFixed(1)}%)`;
}
/** Posts: the profile photo in the colours of the gift backdrops. */
function buildPosts() {
  const w = 133.33, h = 178, set: [Gift, number, number, number, string][] = [
    [STRIP[0], 1, 0, 0, '158'], [STRIP[3], 1.5, -0.1, 0.12, '131'], [STRIP[1], 1.15, 0, 0.05, '112'],
    [STRIP[4], 1.3, 0.05, -0.04, '97'], [STRIP[2], 1.05, 0, 0, '84'], [STRIP[5], 1.7, -0.14, 0.16, '76'],
    [STRIP[6], 1.2, 0.02, 0.04, '71'], [STRIP[1], 1.6, -0.1, 0.14, '69'], [STRIP[0], 1.4, 0.04, 0.1, '64'],
    [STRIP[2], 1.5, 0.06, 0.12, '58'], [STRIP[3], 1.1, 0, 0.02, '55'], [STRIP[4], 1.65, -0.12, 0.15, '51'],
    [STRIP[5], 1.25, 0.03, 0.06, '47'], [STRIP[0], 1.8, -0.16, 0.18, '45'], [STRIP[6], 1.45, 0.05, 0.1, '40'],
  ];
  Promise.all([loadImage(avatarUrl), ...set.map(([g]) => loadImage(g.symbol))]).then(([photo, ...marks]) => set.forEach(([gift, zoom, ox, oy, views], i) => {
    const node = el('post', `<canvas></canvas><span>${ICONS.views}${views}</span>`, posts);
    node.style.cssText = `position:absolute;left:${(i % 3) * (w + 1)}px;top:${POSTS_Y + Math.floor(i / 3) * (h + 1)}px;width:${w}px;height:${h}px`;
    const ctx = backdropCanvas(node.querySelector('canvas')!, w, h, gift, marks[i], 'post'), size = h * zoom;
    if (i % 4 === 0) ctx.globalCompositeOperation = 'source-over'; else ctx.globalCompositeOperation = i % 2 ? 'multiply' : 'luminosity';
    ctx.drawImage(photo, (w - size) / 2 + ox * h, (h - size) / 2 + oy * h, size, size);
    ctx.globalCompositeOperation = 'source-over';
    const shade = ctx.createLinearGradient(0, h - 44, 0, h);
    shade.addColorStop(0, '#0000'); shade.addColorStop(1, '#0007');
    ctx.fillStyle = shade; ctx.fillRect(0, h - 44, w, 44);
  }));
}

// ---------- gestures ----------
type Grab = { kind: 'scroll' | 'try' | 'tabs' | 'rose' | 'button' | 'dismiss'; x: number; y: number; moved: boolean; tracker: Tracker; button?: typeof buttons[number] };
let grab: Grab | undefined, anchorX = 252;
const local = (e: PointerEvent) => { const b = phone.getBoundingClientRect(), k = b.width / W; return [(e.clientX - b.left) / k, (e.clientY - b.top) / k]; };
const inside = (x: number, y: number, x0: number, y0: number, w: number, h: number) => x > x0 && x < x0 + w && y > y0 && y < y0 + h;

phone.addEventListener('pointerdown', (e) => {
  if (grab) return;
  const [x, y] = local(e), now = performance.now(), tabsY = Math.max(TABS.pin, TABS.y + STRIP_ROOM * room.value - scroll.value);
  phone.setPointerCapture(e.pointerId);
  const button = buttons.find((b) => inside(x, y, b.x - 6, 56, b.w + 12, 60));
  let kind: Grab['kind'] = 'scroll';
  if (button && !(button === story && swap.target)) { kind = 'button'; button.press.to(1); }
  else if (inside(x, y, tabsX, tabsY - 4, tabsWidth, TABS.h + 8)) { kind = 'tabs'; tabLens.grab(x); }
  else if (open && inside(x, y, TRY.x - 6, TRY.y - 6, TRY.w + 12, TRY.h + 12)) { kind = 'try'; tryLens.grab(x); }
  else if (scroll.value < 16 && Math.hypot(x - roseX(), y - NAME_Y) < 26) { kind = 'rose'; pressRose.to(1); }
  else if (open) kind = 'dismiss';
  if (kind === 'scroll' || kind === 'dismiss') scroll.grab();
  const tracker = new Tracker();
  tracker.reset(kind === 'try' || kind === 'tabs' ? x : y, now);
  grab = { kind, x, y, moved: false, tracker, button };
  wake();
});
phone.addEventListener('pointermove', (e) => {
  if (!grab) return;
  const [x, y] = local(e), now = performance.now();
  if (!grab.moved && Math.hypot(x - grab.x, y - grab.y) > 6) {
    grab.moved = true;
    if (grab.kind === 'dismiss' || grab.kind === 'rose') {   // moved instead of tapping - this is a scroll
      pressRose.to(0); toggle(false); grab.kind = 'scroll'; scroll.grab(); grab.y = y; grab.tracker.reset(y, now);
    } else if (grab.kind === 'tabs' && Math.abs(y - grab.y) > Math.abs(x - grab.x) * 1.3) {   // started on the tabs but goes up
      tabLens.cancel(); toggle(false); grab.kind = 'scroll'; scroll.grab(); grab.y = y; grab.tracker.reset(y, now);
    }
  }
  if (grab.kind === 'scroll') { scroll.drag(grab.y - y); grab.y = y; grab.tracker.push(y, now); }
  if (grab.kind === 'try') { tryLens.drag(x); grab.tracker.push(x, now); }
  if (grab.kind === 'tabs') { tabLens.drag(x); grab.tracker.push(x, now); }
  wake();
});
const finish = () => {
  if (!grab) return;
  const g = grab, v = g.tracker.velocity(performance.now());
  grab = undefined;
  if (g.kind === 'scroll') scroll.release(-v);
  if (g.kind === 'button') g.button!.press.to(0);
  if (g.kind === 'rose') { pressRose.to(0); if (!open) anchorX = roseX(); toggle(!open); }
  if (g.kind === 'dismiss') { scroll.release(0); toggle(false); }
  if (g.kind === 'tabs') tabLens.release(v, g.moved);
  if (g.kind === 'try') { const same = tryLens.selected; if (tryLens.release(v, g.moved) === same && !g.moved) toggle(false); }
  wake();
};
phone.addEventListener('pointerup', finish);
phone.addEventListener('pointercancel', finish);
phone.addEventListener('wheel', (e) => { scroll.grab(); scroll.drag(e.deltaY); scroll.release(0); wake(); }, { passive: true });

// ---------- loop: runs only while something moves ----------
let running = false, last = 0;
function wake() {
  if (running) return;
  running = true;
  last = 0;
  requestAnimationFrame(loop);
}
function loop(now: number) {
  frame(last ? Math.min((now - last) / 1000, 1 / 24) : 1 / 60);
  last = now;
  const busy = grab || later.length || !scroll.resting || clock - wave.at < 1.1 || !tryLens.resting || !tabLens.resting || springs().some((s) => !s.resting);
  if (busy) requestAnimationFrame(loop); else running = false;
}

// On a computer - a framed phone that fits the window height, on a phone - full screen.
function fit() {
  const w = innerWidth, h = innerHeight, bare = new URLSearchParams(location.search).has('bare');
  const wide = !bare && w > 520, k = bare ? 1 : wide ? Math.min(1.15, (h - 60) / (H + 24)) : Math.min(w / W, h / H);
  document.body.classList.toggle('framed', wide);
  phone.style.transform = k === 1 ? '' : `scale(${k})`;
  (window as any).__scale = k;
}
addEventListener('resize', () => { fit(); patternKey = ''; wake(); });
fit();
wake();
document.fonts?.ready.then(() => { patternKey = ''; wake(); });
Object.assign(window, { __settled: settled, __scene: { scroll, tryLens, tabLens, get open() { return open; }, get running() { return running; }, roseX } });
