import { anyDoorOpen, engineOn, type FnDef, type Macro, type Snapshot, type StateValue } from "./catalog";
import { game } from "./GameLink";

/** Krok makra się nie udał: gra nie potwierdziła oczekiwanego stanu. */
class StepFailed extends Error {}

type State = Record<string, StateValue>;

export interface MacroOptions {
	/** Które drzwi otwiera przystanek. Pusta lista: wszystkie. */
	doors: number[];
	/** Czy odjazd czeka, aż pasażerowie wsiądą i wysiądą. */
	waitForPassengers: boolean;
	/** Cały przystanek po jednym wciśnięciu, razem z biletami i odjazdem. */
	auto: boolean;
}

/** Tyle trzeba odczekać, żeby ponowne wciśnięcie zadziałało. Chroni przed przypadkowym podwójnym wciśnięciem. */
const SKIP_GUARD_MS = 3000;
const CANCEL_GUARD_MS = 1500;
/** Najdłuższe czekanie na pasażerów, zanim makro się podda. */
const PASSENGERS_MS = 180_000;
/** Kierowca może wstać (np. sprawdzić bilety). Tyle najdłużej czekamy na jego powrót. */
const AWAY_MS = 600_000;
/** Tyle może milczeć sama gra, zanim uznamy, że została zamknięta. */
const GAME_SILENT_MS = 15_000;
/** Odstęp między kolejnymi próbami sprzedaży biletu. */
const SELL_RETRY_MS = 4000;
/** Po takim czasie bez reakcji żadnych drzwi wciśnięcie uznajemy za pominięte. Zamykanie gra potwierdza po około 1,1 s. */
const DOOR_REACTION_MS = 2500;
const sleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

function now(): Snapshot {
	const snap = game.current;
	if (!snap?.bus) throw new StepFailed("gracz nie siedzi w autobusie");
	return snap;
}

/** W pauzie gra nie przyjmie wciśnięcia, więc makro czeka na powrót do jazdy. */
async function unpaused(): Promise<void> {
	if (now().state.paused === true && !(await game.waitFor((snap) => snap?.state.paused !== true, AWAY_MS))) throw new StepFailed("pauza");
}

/** Doprowadza do stanu: jeśli jeszcze go nie ma, wciska przycisk i czeka na potwierdzenie z gry. */
async function ensure(done: (s: State) => boolean, cmd: string, ms: number): Promise<void> {
	if (done(now().state)) return;
	await unpaused();
	if (!(await game.send("press", cmd))) throw new StepFailed("gra nie działa");
	if (!(await game.waitFor((snap) => !!snap?.bus && done(snap.state), ms))) throw new StepFailed(cmd);
}

/** Makra zmieniające hamulec, silnik i drzwi działają tylko na postoju. */
function requireStandstill(): void {
	if (now().state.speed !== 0) throw new StepFailed("autobus jedzie");
}

const setBrake = (on: boolean) => ensure((s) => s.parking_brake === on, "parking_brake", 2000);

/** Pełny prąd. Silnik reaguje na swój przycisk tylko na tym stopniu. */
const FULL_POWER = 2;

/**
 * Przekręca stacyjkę do podanego stopnia. Przycisk zasilania przechodzi zawsze na następny:
 * w jednych autobusach 0 -> 2 -> 0, w innych (np. Ebusco 3.0) 0 -> 1 (same światła) -> 2 -> 0.
 */
async function setPower(target: number): Promise<void> {
	for (let i = 0; i < 3 && now().state.power !== target; i++) {
		const before = now().state.power;
		await ensure((s) => s.power !== before, "power", 3000);
	}
	if (now().state.power !== target) throw new StepFailed("power");
}

async function engineOff(): Promise<void> {
	// Na niższym stopniu gra pomija przycisk silnika, wtedy gasi go dopiero odcięcie prądu.
	if (now().state.power === FULL_POWER) await ensure((s) => s.ignition === 0, "ignition", 6000);
	await setPower(0);
	if (!(await game.waitFor((snap) => snap?.state.ignition === 0, 3000))) throw new StepFailed("silnik");
}

/**
 * Wciska drzwi i czeka na skutek. Gra pomija wciśnięcie, dopóki drzwi są w ruchu (w długich autobusach około 3 s),
 * więc gdy żadne nie zareagowały, próbuje jeszcze raz. Gdy choć jedne ruszyły, tylko czeka, żeby ich nie cofnąć.
 */
async function moveDoors(cmds: string[], done: (s: State) => boolean, ms: number): Promise<void> {
	const flags = (s: State) => [1, 2, 3, 4, 5].map((n) => s[`door${n}`]).join();
	const end = Date.now() + ms;
	while (!done(now().state)) {
		if (Date.now() >= end) throw new StepFailed("drzwi");
		await unpaused();
		const before = flags(now().state);
		for (const cmd of cmds) if (!(await game.send("press", cmd))) throw new StepFailed("gra nie działa");
		if (!(await game.waitFor((snap) => !!snap?.bus && flags(snap.state) !== before, DOOR_REACTION_MS))) continue;
		if (!(await game.waitFor((snap) => !!snap?.bus && done(snap.state), Math.max(0, end - Date.now())))) throw new StepFailed("drzwi");
	}
}

async function closeDoors(): Promise<void> {
	const { state, available } = now();
	const open = [1, 2, 3, 4, 5].filter((n) => state[`door${n}`] === true);
	const all = available.door_all === true && state.door_all === true;
	await moveDoors(all ? ["door_all"] : open.map((n) => `door${n}`), (s) => !anyDoorOpen(s), 12000);
}

async function openDoors(wanted: number[]): Promise<void> {
	const snap = now();
	const existing = Array.from({ length: Number(snap.available.doors ?? 0) }, (_, i) => i + 1);
	const chosen = existing.filter((n) => wanted.includes(n));
	// Autobus bez wybranych drzwi (np. dwoje drzwi, a wybrane trzecie): otwieramy wszystkie.
	const list = chosen.length > 0 ? chosen : existing;
	const all = list.length === existing.length && snap.available.door_all === true;
	const closed = list.filter((n) => snap.state[`door${n}`] !== true).map((n) => `door${n}`);
	await moveDoors(all ? ["door_all"] : closed, (s) => list.every((n) => s[`door${n}`] === true), 8000);
}

/**
 * Czeka na spokój przy drzwiach. W automacie sprzedaje przy tym bilety i wysuwa rampę dla wózka.
 * "done": można odjeżdżać, "interrupted": użytkownik wcisnął klawisz ponownie, "taken-over": sam zamknął drzwi albo ruszył.
 */
async function waitForPassengers(auto: boolean): Promise<"done" | "interrupted" | "taken-over"> {
	waitingSince = Date.now();
	changed();
	const { bus } = now();
	let lastSell = 0, rampTried = false;
	let deadline = Date.now() + PASSENGERS_MS, lastSeen = Date.now(), awaySince: number | undefined;
	try {
		for (let calm = 0; calm < (auto ? 6 : 3); ) {
			if (interrupted) return "interrupted";
			await sleep(250);
			const snap = game.current;
			if (snap) lastSeen = Date.now();
			else if (Date.now() - lastSeen > GAME_SILENT_MS) throw new StepFailed("gra nie działa");
			if (!snap?.bus || snap.state.paused === true) {
				// Kierowca wstał albo włączył pauzę: nic nie robimy i liczymy czas od nowa, gdy wróci.
				awaySince ??= Date.now();
				if (Date.now() - awaySince > AWAY_MS) throw new StepFailed("kierowca nie wrócił");
				deadline = Date.now() + PASSENGERS_MS;
				calm = 0;
				continue;
			}
			awaySince = undefined;
			if (snap.bus !== bus) return "taken-over";
			if (Date.now() > deadline) throw new StepFailed("pasażerowie");
			const { state, available } = snap;
			if (!anyDoorOpen(state) || state.speed !== 0) return "taken-over";
			if (auto && state.ticket && Date.now() - lastSell > SELL_RETRY_MS) {
				lastSell = Date.now();
				await game.send("press", "sell_ticket");
			}
			if (auto && state.wheelchair === true && available.ramp === true && state.ramp === 0 && !rampTried) {
				rampTried = true;
				await ensure((s) => s.ramp === 3, "ramp", 12000).catch(() => undefined);
			}
			calm = Number(state.waiting) > 0 || state.ticket ? 0 : calm + 1;
		}
		return "done";
	} finally {
		waitingSince = undefined;
		changed();
	}
}

/** Rampa, drzwi, podniesienie i dopiero na końcu hamulec. */
async function depart(auto: boolean): Promise<void> {
	if (now().state.ramp !== 0) await ensure((s) => s.ramp === 0, "ramp", 12000);
	for (let attempt = 1; ; attempt++) {
		try {
			await closeDoors();
			break;
		} catch (e) {
			// Ktoś stanął w drzwiach: chwila przerwy i jeszcze raz.
			if (attempt === 3) throw e;
			await sleep(2000);
		}
	}
	await ensure((s) => s.kneel !== true, "kneel", 5000);
	// Gra trzyma hamulec, dopóki autobus się nie podniesie.
	if (!(await game.waitFor((snap) => snap?.state.raised === true, 8000))) throw new StepFailed("podnoszenie");
	// Na biegu autobus mógłby sam się potoczyć, więc automat zostawia wtedy hamulec kierowcy.
	if (auto && now().state.gear !== 0) return;
	await setBrake(false);
}

const MACROS: Record<Macro, (options: MacroOptions) => Promise<void>> = {
	/** Prąd i silnik jednym wciśnięciem, drugie wszystko gasi. */
	async quick_start() {
		if (engineOn(now().state)) {
			requireStandstill();
			return engineOff();
		}
		// Silnik może jeszcze gasnąć po poprzednim wciśnięciu.
		if (!(await game.waitFor((snap) => snap?.state.ignition === 0, 5000))) throw new StepFailed("silnik gaśnie");
		await setPower(FULL_POWER);
		await ensure((s) => s.ignition === 3, "engine_quick", 1500).catch(() => ensure((s) => s.ignition === 3, "ignition", 9000));
	},

	async bus_stop(options) {
		requireStandstill();
		const { state, available } = now();
		if (anyDoorOpen(state) || state.kneel === true) {
			const wait = options.waitForPassengers && anyDoorOpen(state) && state.logged_in === true;
			if (wait && (await waitForPassengers(options.auto)) === "taken-over") return;
			return depart(false);
		}
		// Drzwi już zamknięte: zostaje tylko odjazd.
		if (state.trip === 3) return setBrake(false);

		await setBrake(true);
		if (available.kneel === true) await ensure((s) => s.kneel === true, "kneel", 5000);
		await openDoors(options.doors);

		// Dalej tylko automat i tylko na przystanku trasy: gdzie indziej nie byłoby na kogo czekać i drzwi zamknęłyby się od razu.
		if (!options.auto || !(await game.waitFor((snap) => snap?.state.trip === 2, 3000))) return;
		automatic = true;
		changed();
		if ((await waitForPassengers(true)) === "done") await depart(true);
	},

	async end_of_route() {
		requireStandstill();
		await setBrake(true);
		await ensure((s) => s.gear === 0, "gear_n", 2000);
		await ensure((s) => s.main_light === 0, "main_light_off", 2000);
		for (const light of ["high_beam", "warning_lights", "indicator_left", "indicator_right", "cabin_light", "cashier_light", "passenger_light"]) {
			await ensure((s) => s[light] !== true, light, 2000);
		}
		await ensure((s) => s.wipers === 0, "wipers_0", 2000);
		await engineOff();
	},

	/** Jedyne makro dozwolone w czasie jazdy. */
	async auto_weather() {
		const { state } = now();
		const lights = Number(state.want_lights ?? 0), wipers = Number(state.want_wipers ?? 0);
		await ensure((s) => s.main_light === lights, lights === 2 ? "main_light_on" : "main_light_off", 2000);
		await ensure((s) => s.wipers === wipers, `wipers_${wipers}`, 2000);
	}
};

let running: Macro | undefined;
/** Trwa obsługa całego przystanku po jednym wciśnięciu. */
let automatic = false;
/** Użytkownik wcisnął klawisz ponownie w trakcie czekania. */
let interrupted = false;
/** Od kiedy makro czeka na pasażerów (undefined: nie czeka). */
let waitingSince: number | undefined;
const listeners = new Set<() => void>();
const changed = () => listeners.forEach((l) => l());

export const isRunning = (def: FnDef): boolean => def.macro !== undefined && def.macro === running;
/** Makro pracuje, ale tylko czeka na pasażerów. */
export const isWaiting = (def: FnDef): boolean => isRunning(def) && waitingSince !== undefined;
export const onMacroChange = (listener: () => void): (() => void) => {
	listeners.add(listener);
	return () => listeners.delete(listener);
};

/**
 * Zwraca opis błędu albo undefined, gdy wszystko się udało.
 * Ponowne wciśnięcie w czasie czekania na pasażerów: automat się wyłącza i zostawia otwarte drzwi,
 * a zwykły odjazd rusza od razu. W innych momentach jest pomijane.
 */
export async function runMacro(macro: Macro, options: MacroOptions): Promise<string | undefined> {
	if (running) {
		const guard = automatic ? CANCEL_GUARD_MS : SKIP_GUARD_MS;
		if (running === macro && waitingSince !== undefined && Date.now() - waitingSince >= guard) interrupted = true;
		return undefined;
	}
	running = macro;
	interrupted = false;
	changed();
	try {
		await MACROS[macro](options);
		return undefined;
	} catch (e) {
		return e instanceof Error ? e.message : String(e);
	} finally {
		running = undefined;
		automatic = false;
		changed();
	}
}
