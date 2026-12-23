import streamDeck, {
	SingletonAction,
	type DidReceiveSettingsEvent,
	type KeyAction,
	type KeyDownEvent,
	type KeyUpEvent,
	type WillAppearEvent,
	type WillDisappearEvent
} from "@elgato/streamdeck";
import type { JsonObject } from "@elgato/utils";
import { PLUGINS, allowsLongPress, findFn, fnsOfGroup, imagePath, isAvailable, resolve, type FnDef, type FnGroup, type Snapshot } from "../core/catalog";
import { dualImage } from "../core/dualImage";
import { game } from "../core/GameLink";
import { isAutomatic, isRunning, isWaiting, onMacroChange, runMacro, type MacroOptions } from "../core/macros";

/** Od tylu ms wciśnięcie jest długie. */
const LONG_PRESS_MS = 500;
/** Połowa okresu migania klawiszy, które wymagają uwagi. */
const PULSE_MS = 500;

type Settings = JsonObject & {
	Function?: string;
	/** Druga funkcja, pod długim wciśnięciem. */
	LongFunction?: string;
	ShowLabel?: boolean;
	Label?: string;
	/** Przystanek: "all" albo numery drzwi, np. "13". */
	Doors?: string;
	/** Przystanek: czy odjazd czeka na pasażerów (domyślnie tak). */
	Wait?: boolean;
	/** Przystanek: cały po jednym wciśnięciu (domyślnie tak dla asystenta). */
	Auto?: boolean;
	/** Miganie, gdy klawisz wymaga uwagi (domyślnie tak). */
	Pulse?: boolean;
	/** Tekst na wyświetlacz autobusu. */
	LedText?: string;
};

const macroOptions = (def: FnDef, s: Settings): MacroOptions => ({
	auto: s.Auto ?? def.id === "stop_assistant",
	doors: [...(s.Doors ?? "")].map(Number).filter((n) => n >= 1 && n <= 5),
	waitForPassengers: s.Wait !== false
});

interface Key {
	action: KeyAction<Settings>;
	settings: Settings;
	image?: string;
	title?: string;
	unsubscribe: () => void;
}

/** Klawisze jednej grupy przycisków (jedna instancja na grupę z katalogu). */
export class BusButton extends SingletonAction<Settings> {
	override readonly manifestId: string;
	private readonly fns: FnDef[];
	private readonly keys = new Map<string, Key>();
	/** Klawisz -> trzymane polecenie. Puszczenie musi dotyczyć tego samego, co wciśnięto. */
	private readonly holding = new Map<string, string>();
	/** Klawisz -> czekanie, czy wciśnięcie okaże się długie. */
	private readonly pending = new Map<string, { short: FnDef; timer: ReturnType<typeof setTimeout> }>();

	/** Odświeża migające klawisze. Działa tylko, gdy jakiś klawisz jest widoczny. */
	private ticker: ReturnType<typeof setInterval> | undefined;

	constructor(group: FnGroup) {
		super();
		this.manifestId = `${PLUGINS[group.plugin].uuid}.${group.id}`;
		this.fns = fnsOfGroup(group.id);
	}

	override onWillAppear(ev: WillAppearEvent<Settings>): void {
		if (!ev.action.isKey()) return;
		const id = ev.action.id;
		this.keys.get(id)?.unsubscribe();
		const stopGame = game.subscribe((snap) => this.render(key, snap));
		const stopMacro = onMacroChange(() => this.render(key, game.current));
		const key: Key = {
			action: ev.action,
			settings: ev.payload.settings,
			unsubscribe: () => {
				stopGame();
				stopMacro();
			}
		};
		this.keys.set(id, key);
		this.ticker ??= setInterval(() => this.keys.forEach((k) => this.render(k, game.current)), PULSE_MS / 2);
		this.render(key, game.current);
	}

	override onWillDisappear(ev: WillDisappearEvent<Settings>): Promise<void> {
		const id = ev.action.id;
		this.keys.get(id)?.unsubscribe();
		this.keys.delete(id);
		if (this.keys.size === 0) {
			clearInterval(this.ticker);
			this.ticker = undefined;
		}
		clearTimeout(this.pending.get(id)?.timer);
		this.pending.delete(id);
		return this.release(id);
	}

	override onDidReceiveSettings(ev: DidReceiveSettingsEvent<Settings>): void {
		const key = this.keys.get(ev.action.id);
		if (!key) return;
		key.settings = ev.payload.settings;
		this.render(key, game.current);
	}

	override async onKeyDown(ev: KeyDownEvent<Settings>): Promise<void> {
		const id = ev.action.id;
		const def = this.fnOf(ev.payload.settings);
		const long = this.longOf(ev.payload.settings, def);
		if (long) {
			// Krótkie rozstrzyga się przy puszczeniu, długie zaraz po przekroczeniu progu.
			const timer = setTimeout(() => {
				this.pending.delete(id);
				void this.press(ev.action, long, ev.payload.settings);
			}, LONG_PRESS_MS);
			this.pending.set(id, { short: def, timer });
			return;
		}
		if (!def.hold) return this.press(ev.action, def, ev.payload.settings);
		if (!this.usable(def)) return ev.action.showAlert();
		this.holding.set(id, def.cmd);
		if (!(await game.send("down", def.cmd))) await ev.action.showAlert();
	}

	override async onKeyUp(ev: KeyUpEvent<Settings>): Promise<void> {
		const waiting = this.pending.get(ev.action.id);
		if (waiting) {
			clearTimeout(waiting.timer);
			this.pending.delete(ev.action.id);
			await this.press(ev.action, waiting.short, ev.payload.settings);
		}
		await this.release(ev.action.id);
	}

	private usable(def: FnDef): boolean {
		const snap = game.current;
		return !!snap && isAvailable(def, snap);
	}

	private async press(action: KeyDownEvent<Settings>["action"] | KeyUpEvent<Settings>["action"], def: FnDef, settings: Settings): Promise<void> {
		if (def.gauge) return;
		if (!this.usable(def)) return action.showAlert();
		if (def.led) return this.toggleLed(action, settings);
		// Asystent najpierw sprzedaje bilet, także gdy odjazd czeka na pasażerów. Automat robi to sam, więc wtedy wciśnięcie go wyłącza.
		if (def.id === "stop_assistant" && !isAutomatic() && resolve(def, game.current).variant === "ticket") {
			await game.send("press", "sell_ticket");
			return;
		}
		if (!def.macro) {
			if (!(await game.send("press", def.cmd))) await action.showAlert();
			return;
		}
		streamDeck.logger.info(`${def.id}: wciśnięty, czeka ${game.current?.state.waiting}, kurs ${game.current?.state.trip}`);
		const error = await runMacro(def.macro, macroOptions(def, settings));
		if (!error) return;
		streamDeck.logger.warn(`${def.id}: ${error}`);
		await action.showAlert();
	}

	/** Włącza własny napis albo wraca do automatycznego. Gra wymaga zalogowania w komputerze pokładowym. */
	private async toggleLed(action: KeyDownEvent<Settings>["action"] | KeyUpEvent<Settings>["action"], settings: Settings): Promise<void> {
		const state = game.current?.state;
		const text = settings.LedText?.trim();
		if (!state?.logged_in || (!text && !state.led_custom)) return action.showAlert();
		const restore = !text || (state.led_custom === true && state.led === text);
		if (!(await game.send("led", restore ? "0" : Buffer.from(text, "utf8").toString("hex")))) await action.showAlert();
	}

	private async release(id: string): Promise<void> {
		const cmd = this.holding.get(id);
		if (!cmd) return;
		this.holding.delete(id);
		await game.send("up", cmd);
	}

	private fnOf(settings: Settings): FnDef {
		return this.fns.find((f) => f.id === settings.Function) ?? this.fns[0];
	}

	private longOf(settings: Settings, short: FnDef): FnDef | undefined {
		const long = findFn(settings.LongFunction);
		return long && allowsLongPress(short) && allowsLongPress(long) && long !== short ? long : undefined;
	}

	private render(key: Key, snap: Snapshot | null): void {
		const def = this.fnOf(key.settings);
		const long = this.longOf(key.settings, def);
		const variant = (f: FnDef) => {
			const shown = resolve(f, snap).variant;
			if (isWaiting(f)) return shown === "ticket" ? "ticket" : "wait";
			if (isRunning(f)) return "run";
			const dark = Math.floor(Date.now() / PULSE_MS) % 2 === 1;
			return (dark && snap && key.settings.Pulse !== false && f.pulse?.(shown, snap.state)) || shown;
		};
		const image = long ? dualImage(def, variant(def), long, variant(long)) : imagePath(def, variant(def));
		const title = [key.settings.ShowLabel ? key.settings.Label || def.label : "", snap ? resolve(def, snap).value : game.problem].filter(Boolean).join("\n");
		if (key.image !== image) {
			key.image = image;
			void key.action.setImage(image);
		}
		if (key.title !== title) {
			key.title = title;
			// Pusty tytuł przywraca ten, który użytkownik wpisał w Stream Decku.
			void key.action.setTitle(title || undefined);
		}
	}
}
