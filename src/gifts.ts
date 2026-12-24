/** Gifts from the open library cdn.changes.tg. The models, backdrops and symbols do exist for these gifts, the numbers are within the issued quantity. Ownership is made up: only the rose is real. */
import { BACKDROPS, type Backdrop } from './color';

type Raw = { model: string; symbol: string; backdrop: string; name: string; number: number };
const pack: { strip: Raw[]; grid: Raw[]; image: Record<string, string>; symbol: Record<string, string> } = (window as any).__gifts;
export type Gift = { name: string; image: string; symbol: string; backdrop: Backdrop; number: number };
const make = (g: Raw): Gift => ({
  name: g.name, image: pack.image[g.model], symbol: pack.symbol[g.symbol], backdrop: BACKDROPS[g.backdrop],
  number: g.number,
});
export const STRIP = pack.strip.map(make);
export const GRID = pack.grid.map(make);
