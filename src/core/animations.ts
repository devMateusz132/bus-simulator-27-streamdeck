import { anyDoorOpen, type FnDef, type Snapshot } from "./catalog";
import * as draw from "./draw";
import { OFF, ON, type Picture, type Tile } from "./draw";
import { track, type Motion, type Position } from "./motion";

/** Koniec skali prędkościomierza. */
const MAX_SPEED = 100;
/** Zakres termometru w stopniach. */
const COLD = 5, HOT = 35;

interface Context {
	def: FnDef;
	/** Wariant gotowego obrazka, który klawisz pokazałby bez animacji. */
	variant: string;
	s: Snapshot["state"];
	m: Motion;
	/** Kafelek włączonego albo wyłączonego klawisza, zgodnie z wariantem. */
	tile: Tile;
}

const pic = (t: Tile, body: string, rest: Partial<Picture> = {}): Picture => ({ bg: t.bg, body, ...rest });
/** Zaokrąglenie do części całości. Dzięki temu Stream Deck nie dostaje obrazków różniących się o ułamek piksela. */
const round = (v: number, steps: number): number => Math.round(Math.max(0, Math.min(1, v)) * steps) / steps;
const widest = (doors: Position[]): number => round(Math.max(...doors.map((d) => d.at)), 20);

function door({ def, m }: Context): Picture | undefined {
	const n = def.id.slice(4), d = m.doors[Number(n) - 1];
	if (!d?.moving) return undefined;
	const open = round(d.at, 20), t = open > 0 || d.on ? ON.red : OFF;
	return pic(t, draw.doorNumber(n, open, t));
}

const rampBody = (m: Motion, t: Tile): string => draw.ramp(round(m.ramp.at, 25), t);
const shake = (m: Motion): number => (m.frame % 2 ? 1.5 : -1.5);

function indicator(side: "left" | "right") {
	return ({ variant, m, tile }: Context) => (variant === "on" && m.blink < 1 ? pic(tile, draw.arrow(side, round(0.25 + m.blink, 4), tile)) : undefined);
}

/** Bez wpisu w tej tablicy klawisz ma tylko gotowe obrazki. Brak klatki oznacza, że nic się teraz nie rusza. */
const ANIMATIONS: Record<string, (c: Context) => Picture | undefined> = {
	door1: door, door2: door, door3: door, door4: door, door5: door,
	/** „Wszystkie” idą za tymi drzwiami, które są najmniej otwarte. */
	door_all({ m }) {
		if (!m.doors.some((d) => d.moving)) return undefined;
		const open = round(Math.min(...m.doors.map((d) => d.at)), 20);
		const t = open > 0 || m.doors.every((d) => d.on) ? ON.red : OFF;
		return pic(t, draw.doorAll(open, t));
	},
	kneel({ m }) {
		if (!m.kneel.moving) return undefined;
		return pic(ON.amber, draw.kneel(round(m.kneel.at, 25), !m.kneel.on, ON.amber));
	},
	ramp: ({ m }) => (m.ramp.moving ? pic(ON.blue, rampBody(m, ON.blue)) : undefined),
	ignition({ m }) {
		if (!m.engine.moving) return undefined;
		return pic(OFF, draw.engine(shake(m), OFF), { level: { color: ON.green.bg, share: round(m.engine.at, 40) } });
	},
	indicator_left: indicator("left"),
	indicator_right: indicator("right"),
	warning_lights: ({ variant, m, tile }) => (variant === "on" && m.blink < 1 ? pic(tile, draw.warning(0.86 + 0.14 * round(m.blink, 4), tile)) : undefined),
	horn: ({ variant, m, tile }) => (variant === "on" ? pic(tile, draw.hornWaves(m.frame % 3, tile)) : undefined),
	speed: ({ s, tile }) => pic(tile, draw.gauge(round(Number(s.speed ?? 0) / MAX_SPEED, 100), false, tile)),
	speed_limiter: ({ s, tile }) => pic(tile, draw.gauge(round(Number(s.speed ?? 0) / Math.max(1, Number(s.speed_limit ?? 0)), 60), true, tile)),
	fuel: ({ s, tile }) => pic(tile, draw.fuel(round(Number(s.fuel ?? 0) / 100, 25), tile)),
	temperature: ({ s, tile }) => pic(tile, draw.thermometer(round((Number(s.temperature ?? COLD) - COLD) / (HOT - COLD), 30), tile)),
	sell_ticket: ({ m }) => (m.ticket === undefined ? undefined : pic(ON.amber, draw.ticketPrint(round(m.ticket, 20), ON.amber), { noValue: true })),
	/** W trakcie makra klawisz pokazuje krok, który właśnie trwa. */
	bus_stop({ variant, s, m }) {
		if (variant !== "run") return undefined;
		const t = ON.amber;
		const doors = m.doors.some((d) => d.moving);
		if (!doors && m.kneel.moving) return pic(t, draw.kneel(round(m.kneel.at, 25), !m.kneel.on, t));
		if (!doors && s.ramp !== 0) return pic(t, rampBody(m, t));
		if (doors || anyDoorOpen(s)) return pic(t, draw.doorFull(widest(m.doors), t));
		return pic(t, s.kneel === true ? draw.kneel(1, false, t) : draw.full("brake:P", t));
	},
	/** Pokazuje pierwszą rzecz, która przeszkadza w ruszeniu, razem z jej ruchem. */
	ready({ variant, m }) {
		const t = ON.red;
		if (variant === "engine") return m.engine.moving ? pic(t, draw.engine(shake(m), t), { level: { color: ON.green.bg, share: round(m.engine.at, 40) } }) : undefined;
		if (m.doors.some((d) => d.moving)) return pic(t, draw.doorFull(widest(m.doors), t));
		if (variant === "ramp") return m.ramp.moving ? pic(t, rampBody(m, t)) : undefined;
		if (variant === "kneel") return m.kneel.moving ? pic(t, draw.kneel(round(m.kneel.at, 25), true, t)) : undefined;
		return undefined;
	}
};

/** Klatka animacji klawisza albo nic, gdy wystarczy gotowy obrazek. */
export function animate(def: FnDef, variant: string, snap: Snapshot): Picture | undefined {
	const animation = ANIMATIONS[def.id];
	if (!animation || variant === "na") return undefined;
	return animation({ def, variant, s: snap.state, m: track(snap), tile: variant === "on" ? ON[def.accent] : OFF });
}
