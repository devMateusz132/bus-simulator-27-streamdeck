import { execFile } from "node:child_process";
import { appendFile, readFile, stat, writeFile } from "node:fs/promises";
import path from "node:path";
import type { Snapshot } from "./catalog";

/** Pliki wymiany w folderze zapisów gry. Te same ścieżki ma mod (main.lua). */
const DIR = path.join(process.env.LOCALAPPDATA ?? "", "BusSimulator27", "Saved");
const STATE_FILE = path.join(DIR, "StreamDeck_state.json");
const CMD_FILE = path.join(DIR, "StreamDeck_cmd.txt");

const POLL_MS = 50;
/** Mod odświeża plik co najmniej raz na sekundę. Starszy plik oznacza zamkniętą grę albo ekran ładowania. */
const STALE_MS = 3000;
const MAX_CMD_FILE = 64 * 1024;
/** Co ile sprawdzać, czy gra działa, gdy mod się nie odzywa. */
const PROCESS_CHECK_MS = 20_000;
/** Tyle gra może milczeć po starcie i na ekranach ładowania, zanim uznamy, że moda nie ma. */
const NO_MOD_MS = 60_000;

const isGameRunning = () =>
	new Promise<boolean>((resolve) =>
		execFile("tasklist.exe", ["/FI", "IMAGENAME eq BusSimulator27-Win64-Shipping.exe", "/NH", "/FO", "CSV"], { windowsHide: true }, (err, out) =>
			resolve(!err && out.includes("BusSimulator27"))
		)
	);

type Listener = (snap: Snapshot | null) => void;

/** Łącze z modem BS27StreamDeck: odczyt stanu i wysyłanie poleceń. */
class GameLink {
	private snapshot: Snapshot | null = null;
	private listeners = new Set<Listener>();
	private timer: ReturnType<typeof setInterval> | undefined;
	private busy = false;
	private lastMtime = 0;
	/** Kolejka zapisów: "down" zawsze trafia do pliku przed "up". */
	private queue: Promise<unknown> = Promise.resolve();

	/** Napis na klawisze, gdy gra działa, ale mod się nie odzywa (np. po aktualizacji gry). */
	problem = "";
	private lastCheck = 0;
	private silentSince: number | undefined;

	get current(): Snapshot | null {
		return this.snapshot;
	}

	subscribe(listener: Listener): () => void {
		this.listeners.add(listener);
		this.timer ??= setInterval(() => void this.poll(), POLL_MS);
		return () => {
			this.listeners.delete(listener);
			if (this.listeners.size === 0 && this.timer) {
				clearInterval(this.timer);
				this.timer = undefined;
			}
		};
	}

	/** Czeka, aż migawka spełni warunek. Zwraca false po upływie czasu. */
	waitFor(done: (snap: Snapshot | null) => boolean, ms: number): Promise<boolean> {
		if (done(this.snapshot)) return Promise.resolve(true);
		return new Promise((resolve) => {
			const finish = (ok: boolean) => {
				clearTimeout(timer);
				unsubscribe();
				resolve(ok);
			};
			const timer = setTimeout(() => finish(false), ms);
			const unsubscribe = this.subscribe((snap) => {
				if (done(snap)) finish(true);
			});
		});
	}

	/** Zwraca false, gdy gra nie działa. */
	async send(op: "press" | "down" | "up" | "led", cmd: string): Promise<boolean> {
		const alive = await this.isAlive();
		if (!alive && op !== "up") return false;
		const line = `${Date.now()} ${op} ${cmd}\n`;
		const write = this.queue.then(async () => {
			const size = await stat(CMD_FILE).then((s) => s.size, () => 0);
			// Mod zaczyna od początku, gdy plik zrobi się krótszy.
			await (size > MAX_CMD_FILE ? writeFile(CMD_FILE, line) : appendFile(CMD_FILE, line));
		});
		this.queue = write.catch(() => undefined);
		return write.then(() => true, () => false);
	}

	private async isAlive(): Promise<boolean> {
		return stat(STATE_FILE).then((s) => Date.now() - s.mtimeMs < STALE_MS, () => false);
	}

	private async poll(): Promise<void> {
		if (this.busy) return;
		this.busy = true;
		try {
			const info = await stat(STATE_FILE).catch(() => null);
			if (!info || Date.now() - info.mtimeMs >= STALE_MS) {
				this.lastMtime = 0;
				if (this.snapshot) this.publish(null);
				void this.checkMod();
				return;
			}
			if (info.mtimeMs === this.lastMtime) return;
			// Odczyt w połowie zapisu daje niepełny JSON: wtedy próbujemy ponownie za chwilę.
			const next = JSON.parse(await readFile(STATE_FILE, "utf8")) as Snapshot;
			this.lastMtime = info.mtimeMs;
			this.silentSince = undefined;
			this.problem = "";
			this.publish(next);
		} catch {
			// następna próba za POLL_MS
		} finally {
			this.busy = false;
		}
	}

	/** Odróżnia zamkniętą grę od gry bez działającego moda. */
	private async checkMod(): Promise<void> {
		if (Date.now() - this.lastCheck < PROCESS_CHECK_MS) return;
		this.lastCheck = Date.now();
		this.silentSince = (await isGameRunning()) ? (this.silentSince ?? Date.now()) : undefined;
		if (this.snapshot) return;
		const problem = this.silentSince !== undefined && Date.now() - this.silentSince >= NO_MOD_MS - 1000 ? "BRAK\nMODA" : "";
		if (problem === this.problem) return;
		this.problem = problem;
		this.publish(null);
	}

	private publish(next: Snapshot | null): void {
		this.snapshot = next;
		for (const listener of this.listeners) listener(next);
	}
}

export const game = new GameLink();
