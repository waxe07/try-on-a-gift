/** Gift backdrops from the open library (backdrops.json) and a smooth transition between them in OKLab, so there is no muddy grey halfway. */
export type Backdrop = { name: string; center: string; edge: string; pattern: string; text: string };

export const BACKDROPS: Record<string, Backdrop> = Object.fromEntries(([
  ['Black', '#363738', '#0e0f0f', '#6c6868', '#8c8f91'],
  ['Electric Purple', '#ca70c6', '#9662d4', '#620fb4', '#ebceff'],
  ['Lavender', '#b789e4', '#8a5abc', '#5b10ab', '#e8d1ff'],
  ['Electric Indigo', '#a980f3', '#5b62d8', '#3722ab', '#d8d8ff'],
  ['Neon Blue', '#7596f9', '#6862e4', '#2828bc', '#cfddff'],
  ['Navy Blue', '#6c9edd', '#5c6ec9', '#1239a2', '#d3e1ff'],
  ['Sapphire', '#58a3c8', '#5379c2', '#0d45b6', '#c1deff'],
  ['Sky Blue', '#58b4c8', '#538bc2', '#07609b', '#cde8fd'],
  ['Pacific Cyan', '#5abea6', '#3d95ba', '#02648d', '#b6efff'],
  ['Pacific Green', '#6fc793', '#3b9c84', '#006149', '#c6fff0'],
  ['Emerald', '#78c585', '#42a171', '#006532', '#b9f9d9'],
  ['Mint Green', '#7ecb82', '#459e5a', '#026b22', '#bdffcc'],
  ['Amber', '#dab345', '#b1802a', '#7a3100', '#ffedc7'],
  ['Persimmon', '#e7a75a', '#c5675f', '#ad0e00', '#ffe4d7'],
  ['Strawberry', '#dd8e6f', '#b75a60', '#a90c0c', '#ffd3d3'],
  ['Raspberry', '#e07b85', '#b65980', '#890638', '#ffd6e6'],
  ['Fandango', '#e28ab6', '#a4588b', '#8e054e', '#ffc7eb'],
  ['Hunter Green', '#8fae78', '#4b825b', '#1c491f', '#d8f5de'],
  ['Burgundy', '#a35e66', '#6d414a', '#340307', '#e7bcc0'],
  ['Indigo Dye', '#537991', '#416479', '#031b29', '#c2dcee'],
  ['Midnight Blue', '#5c6985', '#354057', '#030a18', '#bfcce0'],
  ['Onyx Black', '#4d5254', '#313638', '#000000', '#a9abad'],
  ['Grape', '#9d74c1', '#794da0', '#3e0a6b', '#e0bdfe'],
  ['Cobalt Blue', '#6088cf', '#5162b8', '#13247c', '#c2d3f5'],
  ['Turquoise', '#5ec0b8', '#3d928e', '#11534c', '#bdf8f2'],
  ['Copper', '#d08656', '#9d6531', '#602901', '#f4d8be'],
] as const).map(([name, center, edge, pattern, text]) => [name, { name, center, edge, pattern, text }]));

type V3 = [number, number, number];
const toLinear = (v: number) => (v <= 0.04045 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4));
const toGamma = (v: number) => (v <= 0.0031308 ? v * 12.92 : 1.055 * Math.pow(v, 1 / 2.4) - 0.055);

export function oklab(hex: string): V3 {
  const [r, g, b] = [1, 3, 5].map((i) => toLinear(parseInt(hex.slice(i, i + 2), 16) / 255));
  const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b);
  const m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b);
  const s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b);
  return [0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s, 1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s, 0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s];
}
export function mix(a: V3, b: V3, t: number) {
  const [L, A, B] = a.map((v, i) => v + (b[i] - v) * t) as V3;
  const l = (L + 0.3963377774 * A + 0.2158037573 * B) ** 3, m = (L - 0.1055613458 * A - 0.0638541728 * B) ** 3, s = (L - 0.0894841775 * A - 1.291485548 * B) ** 3;
  const rgb = [4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s, -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s, -0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s];
  return `rgb(${rgb.map((v) => Math.round(Math.max(0, Math.min(1, toGamma(v))) * 255)).join(' ')})`;
}

/** Secondary text on the cover: 60 % white over the backdrop centre, made twice as saturated and 1.5 times lighter (PeerInfoHeaderNode). */
export function secondary(hex: string) {
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255), max = Math.max(r, g, b), sat = max ? (max - Math.min(r, g, b)) / max : 0;
  const top = Math.min(1, max * 1.5), k = sat ? Math.min(1, sat * 2.2) / sat : 0;
  return `#${[r, g, b].map((v) => Math.round((0.6 + 0.4 * top * (1 - (1 - v / (max || 1)) * k)) * 255).toString(16).padStart(2, '0')).join('')}`;
}
/** Buttons on a coloured cover: 25 % black over the backdrop edge with 10 % of the centre mixed in. */
export function overCover(center: string, edge: string) {
  return `#${[1, 3, 5].map((i) => Math.round((parseInt(edge.slice(i, i + 2), 16) * 0.9 + parseInt(center.slice(i, i + 2), 16) * 0.1) * 0.75).toString(16).padStart(2, '0')).join('')}`;
}
