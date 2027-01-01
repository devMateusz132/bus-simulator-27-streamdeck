import streamDeck from "@elgato/streamdeck";
import type { Snapshot } from "./catalog";

/**
 * Położenie ruchomych części autobusu, do animacji klawiszy.
 * Przyklęk gra podaje wprost. O drzwiach, rampie i silniku mówi tylko, kiedy ruszają i kiedy stają,
 * więc czas ruchu mierzymy i zapamiętujemy dla każdego autobusu. Koniec animacji zawsze wyznacza gra.
 */
interface Part {
	/** 0 zamknięte, schowane albo zgaszone, 1 przeciwnie. */
	open: number;
	target: 0 | 1;
	from: number;
	/** Początek ruchu. */
	t0: number;
	ms: number;
	moving: boolean;
	/** Gra potwierdziła, że część jest w ruchu. */
	confirmed: boolean;
	/** Od kiedy stan z gry nie zgadza się z rysunkiem. */
	mismatch?: number;
}

export interface Position {
	/** Od 0 do 1. */
	at: number;
	moving: boolean;
	/** Rusza w stronę 1 albo już tam stoi. */
	on: boolean;
}

export interface Motion {
	doors: Position[];
	kneel: Position;
	/** Rampa, wysunięcie i opuszczenie na chodnik razem. */
	ramp: Position;
	engine: Position;
	/** Ile z jasnej fazy migania kierunkowskazu już minęło, najwyżej 1. */
	blink: number;
	/** Bilet w trakcie sprzedaży, od 0 do 1. */
	ticket?: number;
	/** Numer klatki do ruchu bez końca (klakson, drżenie silnika). */
	frame: number;
}

const FRAME_MS = 100;
/** Czas ruchu, zanim zmierzymy prawdziwy: [w stronę 1, z powrotem]. */
const DEFAULT_MS: Record<string, [number, number]> = { door: [2500, 2500], kneel: [1500, 1500], slide: [2000, 2000], turn: [300, 2000], engine: [4000, 1200], ticket: [1000, 1000] };
/** Gra zmienia stan drzwi i znacznik ruchu w różnych chwilach. Krótsza niezgodność to nie nowy ruch. */
const SETTLE_MS = 200;
/** Po takiej przerwie nie wiadomo, co się działo, więc pokazujemy sam stan. */
const GAP_MS = 1500;
/** Dłuższy ruch oznacza, że znacznik w grze się zawiesił. */
const MAX_MS = 15_000;
/** Tyle trwa wypełnianie strzałki kierunkowskazu. Jasna faza w grze jest trochę dłuższa. */
const BLINK_MS = 250;
/** Przyklęk stoi, gdy jego wysokość nie zmienia się od tylu ms. */
const KNEEL_REST_MS = 400;
/** Gotowy bilet zostaje na klawiszu jeszcze przez chwilę. */
const TICKET_HOLD_MS = 600;

const parts = new Map<string, Part>();
let bus: string | null = null;
let doorCount = 0;
let lastUpdate = 0;
let kneelSeen = 0, kneelDown = false, kneelChanged = 0;
let brightSince: number | undefined;
let sale: { t0: number; done?: number } | undefined;

let timer: ReturnType<typeof setInterval> | undefined;
const listeners = new Set<() => void>();
/** Zmierzone czasy: "<autobus>|<część>|<1 albo 0>" -> ms. */
let times: Record<string, number> = {};
let loaded = false;

/** Czasy przetrwają ponowne uruchomienie Stream Decka. */
function load(): void {
	if (loaded) return;
	loaded = true;
	streamDeck.settings.getGlobalSettings<{ times?: Record<string, number> }>().then(
		(saved) => { times = { ...saved.times, ...times }; },
		() => undefined
	);
}

function expected(id: string, target: 0 | 1): number {
	const exact = times[`${bus}|${id}|${target}`];
	if (exact) return exact;
	const kind = id.replace(/\d$/, "");
	// Drzwi, których jeszcze nie mierzyliśmy, ruszają się pewnie jak pozostałe.
	const similar = Object.keys(times).find((k) => k.startsWith(`${bus}|${kind}`) && k.endsWith(`|${target}`));
	return similar ? times[similar] : DEFAULT_MS[kind][target ? 0 : 1];
}

function learn(id: string, target: 0 | 1, ms: number): void {
	if (ms < 150 || ms > MAX_MS) return;
	const key = `${bus}|${id}|${target}`;
	streamDeck.logger.info(`ruch ${key}: ${ms} ms`);
	const old = times[key];
	if (old && Math.abs(old - ms) < 100) return;
	times[key] = ms;
	void streamDeck.settings.setGlobalSettings({ times });
}

const rest = (open: 0 | 1): Part => ({ open, target: open, from: open, t0: 0, ms: 0, moving: false, confirmed: false });

function start(p: Part, id: string, target: 0 | 1, now: number): void {
	Object.assign(p, { target, from: p.open, t0: now, ms: Math.max(1, expected(id, target) * Math.abs(target - p.open)), moving: true, confirmed: false, mismatch: undefined });
}

/**
 * Jeden odczyt części. state: gdzie stoi, move: 1 w stronę 1, -1 z powrotem, 0 stoi, undefined gdy mod tego nie podaje.
 * exact: stan i ruch pochodzą z jednej wartości, więc zmiana bez ruchu to przeskok, a nie początek animacji.
 */
function step(id: string, state: boolean, move: number | undefined, now: number, exact = false): Position {
	const resting = state ? 1 : 0;
	let p = parts.get(id);
	if (!p) parts.set(id, (p = rest(resting)));
	const wanted = move ? (move > 0 ? 1 : 0) : resting;
	if (wanted === p.target) p.mismatch = undefined;
	else if (move !== 0) start(p, id, wanted, now);
	else if (exact) Object.assign(p, rest(resting));
	else {
		p.mismatch ??= now;
		if (!p.moving && now - p.mismatch >= SETTLE_MS) start(p, id, wanted, now);
	}
	if (p.moving) {
		const running = !!move;
		if (running) p.confirmed = true;
		const elapsed = now - p.t0;
		if ((p.confirmed && !running) || (!running && elapsed >= p.ms) || elapsed > MAX_MS) {
			if (p.confirmed && !running && Math.abs(p.target - p.from) === 1) learn(id, p.target, elapsed);
			p.open = p.target;
			p.moving = false;
		} else {
			// Dopóki gra zgłasza ruch, animacja nie dochodzi do końca.
			const k = Math.min(running ? 0.9 : 1, elapsed / p.ms);
			p.open = p.from + (p.target - p.from) * k * k * (3 - 2 * k);
		}
	}
	return { at: p.open, moving: p.moving || p.mismatch !== undefined, on: p.target === 1 };
}

function kneeling(s: Snapshot["state"], now: number): Position {
	const down = s.kneel === true;
	// Starszy mod nie podaje wysokości.
	if (typeof s.kneel_alpha !== "number") return step("kneel", down, undefined, now);
	// Gra zmienia najpierw stan, a wysokość dopiero chwilę później, więc ruch zaczyna się już od zmiany stanu.
	if (s.kneel_alpha !== kneelSeen || down !== kneelDown) {
		kneelSeen = s.kneel_alpha;
		kneelDown = down;
		kneelChanged = now;
	}
	const at = Math.max(0, Math.min(1, kneelSeen));
	return { at, moving: at !== (down ? 1 : 0) && now - kneelChanged < KNEEL_REST_MS, on: down };
}

function selling(active: boolean, now: number): number | undefined {
	if (active) {
		if (!sale || sale.done) sale = { t0: now };
		return Math.min(0.9, (now - sale.t0) / expected("ticket", 1));
	}
	if (!sale) return undefined;
	if (sale.done === undefined) {
		sale.done = now;
		learn("ticket", 1, now - sale.t0);
	}
	if (now - sale.done < TICKET_HOLD_MS) return 1;
	sale = undefined;
	return undefined;
}

/** Położenie wszystkich części w tej chwili. */
export function track(snap: Snapshot): Motion {
	load();
	const now = Date.now(), s = snap.state;
	const count = Number(snap.available.doors ?? 0);
	if (snap.bus !== bus || now - lastUpdate > GAP_MS || count !== doorCount) {
		parts.clear();
		bus = snap.bus;
		doorCount = count;
		kneelSeen = Number(s.kneel_alpha ?? 0);
		kneelDown = s.kneel === true;
		kneelChanged = 0;
		sale = undefined;
	}
	lastUpdate = now;
	if (s.blink !== true) brightSince = undefined;
	else brightSince ??= now;

	const ramp = Number(s.ramp ?? 0), phase = Number(s.ignition ?? 0);
	const doors = Array.from({ length: count }, (_, i) => {
		const move = s[`door_move${i + 1}`];
		return step(`door${i + 1}`, s[`door${i + 1}`] === true, typeof move === "number" ? move : undefined, now);
	});
	// Rampa: 0 schowana, 1 wysuwa się, 2 opada, 3 leży, 4 chowa się.
	const slide = step("slide", ramp === 2 || ramp === 3, ramp === 1 ? 1 : ramp === 4 ? -1 : 0, now, true);
	const turn = step("turn", ramp === 3, ramp === 2 ? 1 : ramp === 4 ? -1 : 0, now, true);
	// Wysuwanie to w grze dwa stany, a chowanie jeden. Udział każdego w ruchu wynika z jego czasu.
	const share = expected("slide", 1) / (expected("slide", 1) + expected("turn", 1));
	const plate: Position = { at: ramp === 4 ? turn.at : share * slide.at + (1 - share) * turn.at, moving: slide.moving || turn.moving, on: ramp !== 0 && ramp !== 4 };
	// Silnik: 0 zgaszony, 1 i 2 rozruch, 3 pracuje, 4 gaśnie.
	const engine = step("engine", phase === 3, phase === 1 || phase === 2 ? 1 : phase === 4 ? -1 : 0, now, true);
	const motion: Motion = {
		doors, engine,
		ramp: plate,
		kneel: kneeling(s, now),
		blink: brightSince === undefined ? 1 : Math.min(1, (now - brightSince) / BLINK_MS),
		ticket: selling(s.selling === true, now),
		frame: Math.floor(now / FRAME_MS)
	};
	const busy = [...doors, plate, engine, motion.kneel].some((p) => p.moving) || motion.blink < 1 || motion.ticket !== undefined || s.horn === true;
	if (busy) timer ??= setInterval(tick, FRAME_MS);
	else stopTimer();
	return motion;
}

function stopTimer(): void {
	clearInterval(timer);
	timer = undefined;
}

function tick(): void {
	// Animowane klawisze zniknęły w trakcie ruchu, np. po zmianie strony.
	if (Date.now() - lastUpdate > GAP_MS) stopTimer();
	else listeners.forEach((l) => l());
}

/** Woła przy każdej klatce, dopóki coś się rusza. */
export function onFrame(listener: () => void): () => void {
	listeners.add(listener);
	return () => {
		listeners.delete(listener);
	};
}
