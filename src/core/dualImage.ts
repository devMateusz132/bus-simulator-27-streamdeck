import { readFileSync } from "node:fs";
import path from "node:path";
import type { FnDef } from "./catalog";
import { levelPath, type Picture } from "./draw";

/** Rysunki klawiszy jako SVG, zapisane przez scripts/generate-icons.ts: "<przycisk>/<wariant>" -> kafelek. */
let tiles: Record<string, Picture> | undefined;
/** Stream Deck uruchamia plugin z jego głównego folderu. */
const load = () => (tiles ??= JSON.parse(readFileSync(path.join(process.cwd(), "imgs", "keys.json"), "utf8")) as Record<string, Picture>);

/** Co narysować: nazwa wariantu gotowej ikony albo klatka animacji. */
export type Drawn = string | Picture;
const pictureOf = (def: FnDef, drawn: Drawn): Picture => (typeof drawn === "string" ? load()[`${def.id}/${drawn}`] : drawn);

const encode = (body: string): string =>
	`data:image/svg+xml;charset=utf8,${encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" width="144" height="144" viewBox="0 0 144 144">${body}</svg>`)}`;
/** Kafelek o podanym położeniu, z poziomem wypełnienia, jeśli klatka go ma. */
const tile = (p: Picture, x: number, size: number, r: number): string =>
	`<rect x="${x}" y="${x}" width="${size}" height="${size}" rx="${r}" fill="${p.bg}"/>` +
	(p.level && p.level.share > 0 ? `<path d="${levelPath(p.level.share, [x, x, size, size], r)}" fill="${p.level.color}"/>` : "");
const symbol = (p: Picture): string => `<g stroke-linecap="round" stroke-linejoin="round">${p.body}</g>`;
const BLACK = `<rect width="144" height="144" fill="#000000"/>`;

/** Klatka animacji zwykłego klawisza, wygląda jak gotowe obrazki z imgs/keys. */
export const frameImage = (p: Picture): string => encode(BLACK + tile(p, 4, 136, 20) + symbol(p));

/**
 * Klawisz z dwiema funkcjami: krótkie wciśnięcie to duży symbol,
 * długie to mały kafelek w prawym dolnym rogu. Oba pokazują swój stan.
 */
export function dualImage(short: FnDef, shortDrawn: Drawn, long: FnDef, longDrawn: Drawn): string {
	const a = pictureOf(short, shortDrawn);
	const b = pictureOf(long, longDrawn);
	return encode(
		`${BLACK}${tile(a, 4, 136, 20)}<g transform="translate(2 0) scale(0.76)">${symbol(a)}</g>` +
		`<rect x="82" y="82" width="62" height="62" rx="14" fill="#000000"/>` +
		`<g transform="translate(86 86) scale(0.375)">${tile(b, 0, 144, 28)}${symbol(b)}</g>`
	);
}
