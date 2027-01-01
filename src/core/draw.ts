import type { Accent } from "./catalog";

/**
 * Rysunki klawiszy jako SVG. Korzysta z nich generator gotowych ikon (scripts/generate-icons.ts)
 * i sam plugin, gdy rysuje klatki animacji (animations.ts).
 */

// ------------------------------------------------------------------ kolory
export interface Tile {
	bg: string;
	fg: string;
}
const DARK = "#111111";
export const LIGHT = "#FFFFFF";
export const OFF: Tile = { bg: "#222326", fg: LIGHT };
/** Wybrana pozycja „wyłączone”: widać wybór, ale kolor nie udaje, że coś działa. */
export const SELECTED_OFF: Tile = { bg: "#C9CDD3", fg: DARK };
export const NA: Tile = { bg: "#141517", fg: "#5A5D63" };
export const ON: Record<Accent, Tile> = {
	red: { bg: "#D92020", fg: LIGHT },
	green: { bg: "#15873B", fg: LIGHT },
	white: { bg: "#15873B", fg: LIGHT },
	blue: { bg: "#1F66E0", fg: LIGHT },
	amber: { bg: "#FFB400", fg: DARK },
	cyan: { bg: "#1FB6D9", fg: DARK },
	orange: { bg: "#F47A1C", fg: DARK }
};

// ------------------------------------------------------------------ rysowanie
interface Paint {
	c: string;
	bg: string;
	sw: number;
}
const N = (v: number) => String(Math.round(v * 100) / 100);
/** Linia. */
const L = (d: string, p: Paint, w = 1) => `<path d="${d}" fill="none" stroke="${p.c}" stroke-width="${N(p.sw * w)}"/>`;
/** Wypełnienie, wewnętrzne kontury są otworami. */
const F = (d: string, p: Paint) => `<path d="${d}" fill="${p.c}" fill-rule="evenodd" stroke="none"/>`;
const circ = (x: number, y: number, r: number) => `M${N(x - r)} ${y}a${r} ${r} 0 1 0 ${2 * r} 0a${r} ${r} 0 1 0 ${-2 * r} 0Z`;
const rr = (x: number, y: number, w: number, h: number, r: number) =>
	`M${x + r} ${y}H${x + w - r}a${r} ${r} 0 0 1 ${r} ${r}V${y + h - r}a${r} ${r} 0 0 1 ${-r} ${r}H${x + r}a${r} ${r} 0 0 1 ${-r} ${-r}V${y + r}a${r} ${r} 0 0 1 ${r} ${-r}Z`;
export const T = (x: number, y: number, size: number, txt: string, c: string) =>
	`<text x="${N(x)}" y="${N(y + size * 0.358)}" font-family="Arial, Helvetica, sans-serif" font-weight="bold" font-size="${N(size)}" fill="${c}" stroke="none" text-anchor="middle">${txt}</text>`;

export type Box = [number, number, number, number];
interface Glyph {
	box: Box;
	/** Symbol bez obrysu na krawędziach. */
	solid?: boolean;
	draw: (p: Paint) => string;
}
const line = (box: Box, d: string, w = 1): Glyph => ({ box, draw: (p) => L(d, p, w) });
const solid = (box: Box, d: string): Glyph => ({ box, solid: true, draw: (p) => F(d, p) });

const WINDSCREEN = "M8 0H62L70 60H0Z";
const SIDE_WINDOW = "M0 30L26 0H70V60H0Z";
const CAMERA = rr(0, 4, 58, 48, 8) + "M64 23L90 6V50L64 33Z";
const BUS_SIDE = "M6 0H88Q98 0 100 12L104 32V50H0V6Q0 0 6 0Z M8 9H26V24H8Z M31 9H49V24H31Z M54 9H72V24H54Z M78 9H89Q92 9 93 14L95 25H78Z";
const SEAT = "M6 0H20Q26 0 27 7L33 44H58Q66 44 66 52V58H24Q17 58 16 51L6 8Z M20 64H60V72H20Z";
const shade = (outline: string, fabric: string): Glyph => ({ box: [0, 0, 70, 60], draw: (p) => L(outline, p) + F(fabric, p) });

/** Rogi lewego skrzydła i jego szyby, prawe jest odbiciem. */
const DOOR_CLOSED = [[11, 11, 33, 11, 33, 86, 11, 86], [16, 17, 28, 17, 28, 62, 16, 62]];
const DOOR_OPEN = [[7, 7, 23, 16, 23, 77, 7, 86], [12, 18, 18, 21, 18, 58, 12, 61]];
/** Drzwi otwarte w podanym stopniu: 0 to zamknięte, 1 otwarte. */
function door(open: number): Glyph {
	let path = "M0 4Q0 0 4 0H66Q70 0 70 4V86H63V7H7V86H0Z";
	for (const mirror of [false, true]) {
		DOOR_CLOSED.forEach((corners, part) => {
			const v = corners.map((c, i) => {
				const now = c + (DOOR_OPEN[part][i] - c) * open;
				return N(mirror && i % 2 === 0 ? 70 - now : now);
			});
			path += ` M${v[0]} ${v[1]}L${v[2]} ${v[3]}L${v[4]} ${v[5]}L${v[6]} ${v[7]}Z`;
		});
	}
	return solid([0, 0, 70, 86], path);
}
const HORN = "M30 34H50Q74 30 80 6V74Q74 50 50 46H30Z";
const WAVES = ["M94 24a22 22 0 0 1 0 32", "M107 14a36 36 0 0 1 0 52"];
/** Klakson z podaną liczbą fal (0-2). */
const horn = (waves: number): Glyph => ({
	box: [0, 6, 118, 68],
	draw: (p) => `<ellipse cx="16" cy="40" rx="18" ry="14" fill="${p.c}" stroke="none"/>` + F(HORN, p) + (waves > 0 ? L(WAVES.slice(0, waves).join(""), p) : "")
});

const G: Record<string, Glyph> = {
	// drzwi i pasażerowie
	door: door(0),
	doorOpen: door(1),
	lock: { box: [0, -6, 60, 82], draw: (p) => L("M12 34V22a18 18 0 0 1 36 0V34", p) + F(rr(0, 32, 60, 44, 8) + circ(30, 54, 7), p) },
	unlock: { box: [0, -6, 60, 82], draw: (p) => L("M12 34V13a18 18 0 0 1 36 0V18", p) + F(rr(0, 32, 60, 44, 8) + circ(30, 54, 7), p) },
	wheelchair: {
		box: [10, 0, 68, 90],
		draw: (p) => F(circ(34, 8, 9), p) + L("M34 24V52H58L68 80H77M34 37H54M24 42A25 25 0 1 0 60 71", p)
	},

	// światła
	lowbeam: { box: [26, 34, 82, 76], draw: (p) => F("M80 34C117 34 117 110 80 110Z", p) + L("M66 38L26 50M66 58L26 70M66 78L26 90M66 98L26 110", p) },
	highbeam: { box: [30, 34, 84, 76], draw: (p) => F("M86 34C123 34 123 110 86 110Z", p) + L("M72 42H30M72 62H30M72 82H30M72 102H30", p) },
	parking: {
		box: [20, 42, 104, 60],
		draw: (p) =>
			F("M54 42C74 42 74 102 54 102Z M90 42C70 42 70 102 90 102Z", p) +
			L("M43 52L22 44M43 72H20M43 92L22 100M101 52L122 44M101 72H124M101 92L122 100", p)
	},
	bulb: solid([0, 0, 42, 60], circ(21, 21, 21) + "M11 46H31V52H11Z M13 54H29V60H13Z"),
	warning: { box: [23, 26, 98, 84], draw: (p) => L("M72 26L121 110H23Z", p, 1.1) + L("M72 60L92 94H52Z", p, 0.85) },
	arrowleft: solid([0, 0, 78, 66], "M0 33L38 0V19H78V47H38V66Z"),
	arrowright: solid([0, 0, 78, 66], "M78 33L40 0V19H0V47H40V66Z"),
	schoolbus: solid([0, -14, 66, 96], rr(0, 0, 66, 70, 10) + rr(8, 10, 50, 30, 4) + circ(13, 55, 5) + circ(53, 55, 5) + "M6 69H20V82H6Z M46 69H60V82H46Z" + circ(10, -7, 6) + circ(56, -7, 6)),

	// jazda
	gearshift: line([-3, -5, 62, 70], "M0 0V60M28 0V60M56 0V30M0 30H56", 1.15),
	key: line([0, 0, 94, 40], `${circ(20, 20, 20)}M40 20H94M76 20V38M92 20V36`, 1.1),
	engine: line(
		[36, 34, 72, 54],
		"M46 56H52V48H62V44H82V48H90L96 56H100V82H94L88 88H58L52 80H46ZM72 44V34M60 34H84M36 58V80M36 69H46M108 60V80M100 70H108"
	),
	power: line([0, 0, 72, 76], "M20 14A34 34 0 1 0 52 14M36 0V36", 1.1),
	plug: { box: [8, 0, 48, 80], draw: (p) => L("M20 0V20M44 0V20M32 56V80", p) + F("M6 18H58V36a26 26 0 0 1 -52 0Z", p) },
	"brake:P": { box: [24, 38, 96, 68], draw: (p) => L(circ(72, 72, 31), p) + L("M38 38a48 48 0 0 0 0 68M106 38a48 48 0 0 1 0 68", p) + T(72.5, 72, 42, "P", p.c) },
	retarder: { box: [24, 38, 96, 68], draw: (p) => L(circ(72, 72, 31), p) + L("M38 38a48 48 0 0 0 0 68M106 38a48 48 0 0 1 0 68", p) + T(72.5, 72, 42, "R", p.c) },
	limiter: { box: [2, -11, 115, 74], draw: (p) => L("M6 60A46 46 0 1 1 94 60M50 56L74 32", p) + F(circ(50, 56, 8) + "M91 15L94 -11L117 12Z", p) },
	horn: horn(2),

	// klimat, szyby
	snow: {
		box: [-41, -46, 82, 92],
		draw: (p) => [0, 60, 120, 180, 240, 300].map((r) => `<g transform="rotate(${r})">${L("M0 0V-46M-12 -39L0 -27L12 -39", p)}</g>`).join("")
	},
	heat: line([0, 0, 72, 80], "M12 0q14 13 0 27q-14 13 0 27q14 13 0 26M36 0q14 13 0 27q-14 13 0 27q14 13 0 26M60 0q14 13 0 27q-14 13 0 27q14 13 0 26"),
	wiper: { box: [0, 10, 70, 54], draw: (p) => L("M0 20Q35 0 70 20L60 64H10Z", p) + L("M40 64L22 28", p, 1.1) },
	windowOpen: { box: [0, 0, 70, 60], draw: (p) => L(SIDE_WINDOW, p) + F("M2 44H68V58H2Z", p) },
	windowClosed: { box: [0, 0, 70, 60], draw: (p) => L(SIDE_WINDOW, p) + F("M15 16H68V58H2V31Z", p) },
	visorFrontUp: shade(WINDSCREEN, "M8 0H62L64 14H6Z"),
	visorFrontDown: shade(WINDSCREEN, "M8 0H62L66 34H4Z"),
	visorSideUp: shade(SIDE_WINDOW, "M26 0H70V14H14Z"),
	visorSideDown: shade(SIDE_WINDOW, "M26 0H70V36H0V30Z"),

	// kabina i kamery
	computer: { box: [20, 32, 104, 86], draw: (p) => L(rr(20, 32, 104, 68, 8), p) + F("M56 104H88L94 118H50Z" + circ(42, 50, 7) + circ(42, 82, 7), p) + L("M42 50V82M60 50H104M60 66H92M60 82H104", p, 0.7) },
	seat: solid([6, 0, 60, 72], SEAT),
	leave: { box: [26, 21, 98, 95], draw: (p) => F(circ(46, 34, 13) + "M26 116V70Q26 54 40 54H52Q66 54 66 70V116H50V88H42V116Z", p) + L("M82 76H122M106 58L124 76L106 94", p) },
	map: line([0, 0, 84, 68], "M0 10L28 0L56 10L84 0V58L56 68L28 58L0 68ZM28 0V58M56 10V68", 0.9),
	camera: solid([0, 4, 90, 48], CAMERA),
	busside: {
		box: [0, 0, 104, 60], solid: true,
		draw: (p) => F(BUS_SIDE, p) + `<path d="${circ(24, 50, 14)}${circ(80, 50, 14)}" fill="${p.bg}" stroke="none"/>` + F(circ(24, 50, 10) + circ(80, 50, 10), p)
	},
	bus: solid([22, 26, 66, 82], rr(22, 26, 66, 70, 10) + rr(30, 36, 50, 30, 4) + circ(35, 81, 5) + circ(75, 81, 5) + "M28 95H42V108H28Z M68 95H82V108H68Z"),
	mirror: line([0, 0, 58, 84], `${rr(0, 16, 40, 68, 12)}M20 16V6Q20 0 27 0H58`),
	zoom: line([0, 0, 74, 74], `${circ(30, 30, 30)}M52 52L74 74M30 17V43M17 30H43`),

	// wskaźniki i makra
	gaugeBig: { box: [0, 0, 100, 62], draw: (p) => L("M6 60A46 46 0 1 1 94 60M50 56L74 26", p) + F(circ(50, 56, 7), p) },
	driveWheel: { box: [0, 0, 84, 84], draw: (p) => L(circ(42, 42, 40), p) + F(circ(42, 42, 11), p) + L("M42 42H4M42 42H80M42 42V80", p, 1.1) },
	roadSign: { box: [0, 0, 80, 80], draw: (p) => L(circ(40, 40, 34), p, 1.7) },
	fuelPump: { box: [0, 0, 74, 84], draw: (p) => F("M4 0H44V84H4Z M11 8H37V32H11Z", p) + L("M44 44H54V66a8 8 0 0 0 16 0V28L56 12", p, 0.9) },
	thermo: { box: [10, 2, 36, 83], draw: (p) => L("M18 52V12a10 10 0 0 1 20 0V52a18 18 0 1 1 -20 0Z", p) + F(circ(28, 67, 8), p) + L("M28 64V32", p, 0.9) },
	busStop: { box: [3, 3, 54, 88], draw: (p) => L(circ(30, 30, 27), p) + T(30, 30, 34, "H", p.c) + L("M30 57V91", p) },
	flag: solid([0, 0, 78, 84], "M0 0H8V84H0Z M12 2H78V50H12Z M28 2H45V18H28Z M61 2H78V18H61Z M12 18H28V34H12Z M45 18H61V34H45Z M28 34H45V50H28Z M61 34H78V50H61Z"),
	bolt: solid([0, 0, 28, 50], "M18 0L0 28H12L8 50L28 19H15Z"),
	quickstart: { box: [36, 6, 72, 82], draw: (p) => L("M46 56H52V48H62V44H82V48H90L96 56H100V82H94L88 88H58L52 80H46ZM36 58V80M36 69H46M108 60V80M100 70H108", p) + F("M78 0L62 24H72L68 42L86 17H75Z", p) },
	ticket: solid([0, 0, 92, 56], "M0 0H92V18a10 10 0 0 0 0 20V56H0V38a10 10 0 0 0 0 -20Z M26 12H32V20H26Z M26 25H32V33H26Z M26 38H32V46H26Z M42 14H78V21H42Z M42 28H70V35H42Z"),
	display: { box: [0, 0, 104, 52], draw: (p) => L(rr(0, 0, 104, 52, 8), p) + F([18, 30, 42, 54, 66, 78].map((x, i) => circ(x + 4, i % 2 ? 20 : 32, 4)).join("") + circ(22, 20, 4) + circ(82, 32, 4), p) },
	people: solid([0, 0, 92, 60], circ(26, 14, 13) + "M0 60V50Q0 32 18 32H34Q52 32 52 50V60Z" + circ(68, 20, 10) + "M58 60V50Q58 40 54 35Q58 33 62 33H74Q92 33 92 48V60Z"),
	sun: { box: [-34, -34, 68, 68], draw: (p) => F(circ(0, 0, 15), p) + L([0, 45, 90, 135, 180, 225, 270, 315].map((a) => { const r = (a * Math.PI) / 180; return `M${N(24 * Math.cos(r))} ${N(24 * Math.sin(r))}L${N(34 * Math.cos(r))} ${N(34 * Math.sin(r))}`; }).join(""), p, 0.9) },
	clock: { box: [0, 0, 80, 80], draw: (p) => L(`${circ(40, 40, 38)}M40 16V40L56 52`, p, 1.1) },

	// dodatki
	plus: line([0, 0, 24, 24], "M12 0V24M0 12H24"),
	minus: line([0, 0, 24, 24], "M0 12H24"),
	up: line([0, 0, 26, 50], "M13 50V1M0 15L13 0L26 15"),
	down: line([0, 0, 26, 50], "M13 0V49M0 35L13 50L26 35"),
	left: line([0, 0, 30, 28], "M30 14H1M14 0L0 14L14 28"),
	right: line([0, 0, 30, 28], "M0 14H29M16 0L30 14L16 28"),
	wheel: { box: [0, 0, 40, 40], draw: (p) => L(circ(20, 20, 20), p) + F(circ(20, 20, 6), p) + L("M20 20H1M20 20H39M20 20V39", p) },
	person: solid([0, 0, 40, 46], circ(20, 10, 10) + "M0 46V40Q0 25 14 25H26Q40 25 40 40V46Z"),
	coin: { box: [0, 0, 44, 44], draw: (p) => L(circ(22, 22, 22), p) + T(22, 22, 28, "&#8364;", p.c) },
	gauge: line([0, 0, 50, 34], "M3 34A24 24 0 1 1 47 34M25 30L36 14")
};

/** Rysuje symbol na środku prostokąta. Grubość linii w pikselach gotowego obrazka (144 px). */
function placeGlyph(g: Glyph, target: Box, tile: Tile, stroke: number): string {
	const pad = g.solid ? 0 : stroke;
	const [x, y, w, h] = g.box;
	const s = Math.min((target[2] - pad) / Math.max(w, 1), (target[3] - pad) / Math.max(h, 1));
	const tx = target[0] + target[2] / 2 - (x + w / 2) * s;
	const ty = target[1] + target[3] / 2 - (y + h / 2) * s;
	return `<g transform="translate(${N(tx)} ${N(ty)}) scale(${Math.round(s * 10000) / 10000})">${g.draw({ c: tile.fg, bg: tile.bg, sw: stroke / s })}</g>`;
}
/** Jak wyżej, dla symbolu o podanej nazwie. */
export function place(name: string, target: Box, tile: Tile, stroke: number): string {
	const g = G[name];
	if (!g) throw new Error(`nieznany symbol ${name}`);
	return placeGlyph(g, target, tile, stroke);
}
export const at = (cx: number, cy: number, w: number, h: number): Box => [cx - w / 2, cy - h / 2, w, h];

// ------------------------------------------------------------------ układy (144 x 144)
function modifier(mod: string, cx: number, cy: number, t: Tile): string {
	if (mod.startsWith("#")) return T(cx, cy, /\d/.test(mod) ? 62 : 34, mod.substring(1), t.fg);
	const size: Record<string, [number, number, number]> = { up: [34, 60, 8], down: [34, 60, 8], left: [36, 36, 8], right: [36, 36, 8], plus: [34, 34, 9], minus: [34, 34, 9] };
	const [w, h, stroke] = size[mod] ?? [40, 44, 5];
	return place(mod, at(cx, cy, w, h), t, stroke);
}
const FULL: Box = [19, 24, 106, 96], SIDE: Box = [18, 30, 70, 84], UPPER: Box = [27, 22, 90, 64];
export const full = (g: string, t: Tile): string => place(g, FULL, t, 8.5);
export const side = (g: string, mod: string, t: Tile): string => place(g, SIDE, t, 7) + modifier(mod, 113, 72, t);
/** Symbol u góry, dół wolny na pozycję przełącznika albo wartość. */
export const upper = (g: string, t: Tile, text = ""): string => place(g, UPPER, t, 7) + (text ? T(72, 112.5, 32, text, t.fg) : "");

// ------------------------------------------------------------------ rysunki, które się ruszają
/** Kafelek klawisza. Gotowe leżą w imgs/keys.json, klatki animacji powstają na bieżąco. */
export interface Picture {
	bg: string;
	body: string;
	/** Kolor zalewający kafelek od dołu do podanej części wysokości. */
	level?: { color: string; share: number };
	/** Klatka zajmuje miejsce tekstu, więc klawisz go nie pokazuje. */
	noValue?: boolean;
}

/** Dolna część zaokrąglonego kafelka. Bez clipPath, bo Stream Deck go nie rysuje. */
export function levelPath(share: number, [x, y, w, h]: Box, r: number): string {
	const top = y + h * (1 - Math.min(1, share)), right = x + w, bottom = y + h;
	const over = Math.max(y + r - top, top - (bottom - r), 0);
	const inset = r - Math.sqrt(r * r - over * over);
	const arc = (ax: number, ay: number) => `A${r} ${r} 0 0 1 ${N(ax)} ${N(ay)}`;
	let d = `M${N(x + inset)} ${N(top)}H${N(right - inset)}`;
	if (top < y + r) d += arc(right, y + r);
	if (top < bottom - r) d += `V${N(bottom - r)}`;
	d += `${arc(right - r, bottom)}H${N(x + r)}${top < bottom - r ? arc(x, bottom - r) : arc(x + inset, top)}`;
	if (top < y + r) d += `V${N(y + r)}${arc(x + inset, top)}`;
	return `${d}Z`;
}

const paint = (t: Tile, sw: number): Paint => ({ c: t.fg, bg: t.bg, sw });
/** Kolor między dwoma podanymi, zapis "#RRGGBB". */
const mix = (a: string, b: string, k: number): string =>
	`#${[1, 3, 5].map((i) => Math.round(parseInt(a.slice(i, i + 2), 16) * (1 - k) + parseInt(b.slice(i, i + 2), 16) * k).toString(16).padStart(2, "0")).join("")}`;

export const doorNumber = (n: string, open: number, t: Tile): string => placeGlyph(door(open), SIDE, t, 7) + modifier(`#${n}`, 113, 72, t);
export const doorAll = (open: number, t: Tile): string => placeGlyph(door(open), UPPER, t, 7) + T(72, 112.5, 32, "WSZ.", t.fg);
export const doorFull = (open: number, t: Tile): string => placeGlyph(door(open), FULL, t, 8.5);

/**
 * Przód autobusu przy krawężniku. low: przyklęk od 0 do 1.
 * Strzałka: w ruchu jego kierunek, na postoju to, co zrobi wciśnięcie.
 */
export function kneel(low: number, up: boolean, t: Tile): string {
	const p = paint(t, 6);
	const body = F(rr(22, 26, 66, 70, 10) + rr(30, 36, 50, 30, 4) + circ(35, 81, 5) + circ(75, 81, 5), p);
	const bus = (low ? `<g transform="rotate(${N(-9 * low)} 82 96)">${body}</g>` : body) + F(`M28 ${N(92 + 8 * low)}H42V108H28Z M68 92H82V108H68Z`, p);
	return `<g transform="translate(38 0)">${bus}</g>` + F("M16 96H50V114H16Z", p) + L("M58 111H127", p) + place(up ? "up" : "down", at(31, 57, 30, 54), t, 8);
}

/** Wózek na podjeździe, który rośnie pod kołami. out: wysunięcie rampy od 0 do 1. */
export function ramp(out: number, t: Tile): string {
	const p = paint(t, 6);
	const height = 34 * out;
	const slope = (Math.atan2(height, 108) * 180) / Math.PI;
	const chair = place("wheelchair", [38, 20 + 10 * out, 66, 92 - 14 * out], t, 8);
	return `<g transform="translate(0 ${N(-height / 2)}) rotate(${N(slope)} 72 116)">${chair}</g>` + (out > 0 ? F(`M18 ${N(122 - height)}L126 122H18Z`, p) : "") + L("M18 124H126", p);
}

/** Zegar ze wskazówką: 0 to lewy koniec skali, 1 prawy. Ze znacznikiem (ogranicznik) 1 to znacznik. */
export function gauge(share: number, marker: boolean, t: Tile): string {
	const r = ((183 + (marker ? 132 : 174) * share) * Math.PI) / 180;
	const needle = `M50 56L${N(50 + 35 * Math.cos(r))} ${N(56 + 35 * Math.sin(r))}`;
	return placeGlyph({
		box: marker ? [2, -11, 115, 74] : [0, 0, 100, 62],
		draw: (p) => L(`M6 60A46 46 0 1 1 94 60${needle}`, p) + F(circ(50, 56, marker ? 8 : 7) + (marker ? "M91 15L94 -11L117 12Z" : ""), p)
	}, UPPER, t, 7);
}

/** Strzałka kierunkowskazu, która wypełnia się od ogona do grotu. */
export function arrow(side: "left" | "right", share: number, t: Tile): string {
	const cut = 78 * (1 - share), half = (33 * cut) / 38;
	const x = (v: number) => N(side === "left" ? v : 78 - v);
	const lit = cut >= 38
		? `M${x(cut)} 19H${x(78)}V47H${x(cut)}Z`
		: `M${x(cut)} ${N(33 - half)}L${x(38)} 0V19H${x(78)}V47H${x(38)}V66L${x(cut)} ${N(33 + half)}Z`;
	return full(`arrow${side}`, { bg: t.bg, fg: mix(t.bg, t.fg, 0.35) }) + placeGlyph(solid([0, 0, 78, 66], lit), FULL, t, 8.5);
}

const zoomed = (scale: number, cx: number, cy: number, body: string) => `<g transform="translate(${N(cx * (1 - scale))} ${N(cy * (1 - scale))}) scale(${N(scale)})">${body}</g>`;
export const warning = (scale: number, t: Tile): string => zoomed(scale, 72, 76, full("warning", t));
export const engine = (shift: number, t: Tile): string => `<g transform="translate(${shift} 0)">${full("engine", t)}</g>`;

export const hornWaves = (waves: number, t: Tile): string => placeGlyph(horn(waves), FULL, t, 8.5);

export const fuel = (share: number, t: Tile): string => placeGlyph({
	box: [0, 0, 74, 84],
	draw: (p) => L("M7 3H41V81H7Z", p, 0.85) + (share > 0 ? F(`M13 ${N(75 - 66 * share)}H35V75H13Z`, p) : "") + L("M44 44H54V66a8 8 0 0 0 16 0V28L56 12", p, 0.9)
}, UPPER, t, 7);

export const thermometer = (share: number, t: Tile): string => placeGlyph({
	box: [10, 2, 36, 83],
	draw: (p) => L("M18 52V12a10 10 0 0 1 20 0V52a18 18 0 1 1 -20 0Z", p, 0.7) + F(circ(28, 67, 11), p) + L(`M28 64V${N(58 - 42 * share)}`, p, 1.3)
}, UPPER, t, 7);

/** Bilet wysuwający się ze szczeliny u góry klawisza. */
export function ticketPrint(share: number, t: Tile): string {
	const cut = 56 * (1 - share);
	const notch = Math.sqrt(Math.max(0, 100 - (cut - 28) ** 2));
	let d = "";
	if (cut >= 38) d = `M0 ${N(cut)}H92V56H0Z`;
	else if (cut > 18) d = `M${N(notch)} ${N(cut)}H${N(92 - notch)}A10 10 0 0 0 92 38V56H0V38A10 10 0 0 0 ${N(notch)} ${N(cut)}Z`;
	else d = `M0 ${N(cut)}H92V18a10 10 0 0 0 0 20V56H0V38a10 10 0 0 0 0 -20Z`;
	for (const [x, y, w, h] of [[26, 12, 6, 8], [26, 25, 6, 8], [26, 38, 6, 8], [42, 14, 36, 7], [42, 28, 28, 7]]) {
		const top = Math.max(y, cut);
		if (top < y + h) d += ` M${x} ${N(top)}H${x + w}V${y + h}H${x}Z`;
	}
	// Dolny brzeg biletu zjeżdża od szczeliny w dół.
	const body = `<g transform="translate(27 ${N(44 - cut * 0.98)}) scale(0.98)">${F(d, paint(t, 0))}</g>`;
	return L("M26 34H118", paint(t, 9)) + (share > 0 ? body : "");
}
