# meetify Phase 1: Foundation + UI Shell — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Build a polished, clickable desktop UI shell for meetify — all four screens (Record, Library, Meeting detail, Settings) driven by realistic mock data, with a distinctive light/dark visual design. No real audio capture or AI yet.

**Architecture:** React 19 + TypeScript frontend inside the existing Tauri v2 app. A lightweight Zustand store holds meetings + settings, backed by a swappable repository (localStorage-backed mock in Phase 1; real Tauri/Rust persistence in a later phase). Hash-based routing switches screens. Visual design uses a hand-authored CSS design-token system (custom properties) for full control over a non-templated look, theme-aware light/dark.

**Tech Stack:** React 19, TypeScript (strict), Vite 7, Tauri v2, `react-router-dom` v7 (HashRouter), `zustand`, `lucide-react` (icons), plain CSS with design tokens. `vitest` + `@testing-library/react` for logic/unit tests.

## Global Constraints

- Platforms targeted: macOS 13+ and Windows (UI must not assume either OS in Phase 1).
- Audio only — no camera/video anywhere in the UI.
- TypeScript strict mode stays on (`strict`, `noUnusedLocals`, `noUnusedParameters`, `noFallthroughCasesInSwitch`) — code must compile clean under `tsc`.
- Providers referenced in UI: transcription = OpenAI · Gemini · ElevenLabs; summary = OpenAI · Gemini only.
- Languages referenced in UI: `English` · `Bangla` · `Bangla + English` · `Auto-detect`.
- Speaker labels in transcripts: `You` (mic) and `Participants` (system); never invent other fixed labels.
- Design must be theme-aware (light + dark) and keyboard-navigable.
- Phase 1 persists to `localStorage` via a `MeetingsRepository` interface — no Rust/IPC calls yet, but the interface must be async so the real impl can swap in unchanged.
- Commit after every task with a `feat:`/`chore:`/`test:` message.

---

### Task 1: Project foundation — dependencies, routing, app shell, theme system

**Files:**
- Modify: `package.json` (add deps)
- Create: `src/main.tsx` (replace body — wrap in router + theme)
- Create: `src/app/AppShell.tsx` (sidebar layout + nav + theme toggle)
- Create: `src/app/routes.tsx` (route table)
- Create: `src/styles/tokens.css` (design tokens, light/dark)
- Create: `src/styles/global.css` (reset + base element styles)
- Create: `src/lib/theme.ts` (theme get/set, persists to localStorage, sets `data-theme` on `<html>`)
- Delete: `src/App.tsx`, `src/App.css`, `src/assets/react.svg` (template leftovers)
- Test: `src/lib/theme.test.ts`

**Interfaces:**
- Produces:
  - `type Theme = "light" | "dark"`
  - `getTheme(): Theme` — reads `localStorage["meetify.theme"]`, defaults to OS `prefers-color-scheme`.
  - `setTheme(t: Theme): void` — writes localStorage and sets `document.documentElement.dataset.theme`.
  - `AppShell` — React component rendering a left sidebar (nav items: Record, Library, Settings) + `<Outlet/>` for the active screen + a theme toggle button.
  - Routes: `/` → Record, `/library` → Library, `/library/:id` → MeetingDetail, `/settings` → Settings (screens are placeholder components in this task).

- [ ] **Step 1: Install dependencies**

```bash
yarn add react-router-dom zustand lucide-react
yarn add -D vitest @testing-library/react @testing-library/jest-dom jsdom
```

- [ ] **Step 2: Add the test script to `package.json`**

In the `"scripts"` block add:
```json
"test": "vitest run",
"test:watch": "vitest"
```

- [ ] **Step 3: Create `vitest.config.ts`**

```ts
import { defineConfig } from "vitest/config";
import react from "@vitejs/plugin-react";

export default defineConfig({
  plugins: [react()],
  test: { environment: "jsdom", globals: true, setupFiles: ["./src/test-setup.ts"] },
});
```

Create `src/test-setup.ts`:
```ts
import "@testing-library/jest-dom";
```

- [ ] **Step 4: Write the failing test for theme**

Create `src/lib/theme.test.ts`:
```ts
import { getTheme, setTheme } from "./theme";

beforeEach(() => localStorage.clear());

test("setTheme persists and reflects on <html>", () => {
  setTheme("dark");
  expect(document.documentElement.dataset.theme).toBe("dark");
  expect(getTheme()).toBe("dark");
});

test("getTheme falls back to a valid theme when unset", () => {
  expect(["light", "dark"]).toContain(getTheme());
});
```

- [ ] **Step 5: Run the test, verify it fails**

Run: `yarn test src/lib/theme.test.ts`
Expected: FAIL (module `./theme` not found).

- [ ] **Step 6: Implement `src/lib/theme.ts`**

```ts
export type Theme = "light" | "dark";
const KEY = "meetify.theme";

export function getTheme(): Theme {
  const saved = localStorage.getItem(KEY);
  if (saved === "light" || saved === "dark") return saved;
  return window.matchMedia?.("(prefers-color-scheme: dark)").matches ? "dark" : "light";
}

export function setTheme(t: Theme): void {
  localStorage.setItem(KEY, t);
  document.documentElement.dataset.theme = t;
}
```

- [ ] **Step 7: Run the test, verify it passes**

Run: `yarn test src/lib/theme.test.ts`
Expected: PASS (2 passing).

- [ ] **Step 8: Create the design tokens** `src/styles/tokens.css`

Define CSS custom properties for both themes. Distinctive, calm palette (deep indigo accent, warm neutrals) — not the default template blue. Include: `--bg`, `--surface`, `--surface-2`, `--border`, `--text`, `--text-muted`, `--accent`, `--accent-contrast`, `--danger`, `--success`, `--radius`, `--shadow`, spacing scale `--space-1..6`, and a `--rec` recording-red. Provide `:root` (light) and `:root[data-theme="dark"]` overrides. Use a real type scale and a system/Inter font stack.

- [ ] **Step 9: Create `src/styles/global.css`**

Minimal reset (box-sizing, margin 0), base `body` uses `--bg`/`--text`, focus-visible outline using `--accent`, smooth `color`/`background` transitions, scrollbar styling. Import both stylesheets from `main.tsx`.

- [ ] **Step 10: Build `AppShell`, `routes.tsx`, placeholder screens, and rewrite `main.tsx`**

`AppShell.tsx`: fixed left sidebar with the meetify wordmark, nav links (`NavLink` from react-router with active styling) for Record / Library / Settings using lucide icons (`Mic`, `Library`, `Settings`), a theme toggle button at the bottom calling `setTheme`, and a main content area rendering `<Outlet/>`. Create placeholder screen components (`src/screens/RecordScreen.tsx`, `LibraryScreen.tsx`, `MeetingDetailScreen.tsx`, `SettingsScreen.tsx`) that each render just their `<h1>` for now. `routes.tsx` wires the routes under `AppShell`. `main.tsx` renders `<HashRouter>` with the routes and calls `setTheme(getTheme())` once on boot. Delete `App.tsx`, `App.css`, `src/assets/react.svg`.

- [ ] **Step 11: Verify the app runs and navigation + theme work**

Run: `yarn dev` and open http://localhost:1420
Expected: sidebar visible; clicking Record/Library/Settings swaps the heading; theme toggle flips light/dark and persists on reload. Also run `yarn build` — expect a clean `tsc` compile.

- [ ] **Step 12: Commit**

```bash
git add -A
git commit -m "feat: app shell, routing, theme system, design tokens"
```

---

### Task 2: Domain types, app store, and seeded mock repository

**Files:**
- Create: `src/types.ts` (domain model)
- Create: `src/lib/format.ts` (duration/date formatters)
- Create: `src/lib/mockData.ts` (seed meetings + default settings)
- Create: `src/lib/repository.ts` (`MeetingsRepository` interface + localStorage impl)
- Create: `src/store.ts` (Zustand store)
- Test: `src/lib/format.test.ts`, `src/lib/repository.test.ts`

**Interfaces:**
- Produces:
```ts
export type Language = "en" | "bn" | "bn-en" | "auto";
export type Provider = "openai" | "gemini" | "elevenlabs";
export type MeetingStatus = "recording" | "processing" | "done" | "error";
export type Speaker = "You" | "Participants";

export interface TranscriptSegment { speaker: Speaker; start: number; end: number; text: string; }

export interface Meeting {
  id: string;
  title: string;
  createdAt: number;         // epoch ms
  durationSec: number;
  language: Language;
  status: MeetingStatus;
  audio: { micPath: string; systemPath: string };
  transcript: TranscriptSegment[];
  summary: { text: string; transcribeProvider: Provider; summaryProvider: Exclude<Provider,"elevenlabs"> } | null;
  error?: string;
}

export interface Settings {
  transcribeProvider: Provider;
  transcribeModel: string;
  summaryProvider: Exclude<Provider, "elevenlabs">;
  summaryModel: string;
  defaultLanguage: Language;
  apiKeys: Record<Provider, string>;   // masked in UI; Phase 1 stores in localStorage, later phase → keychain
}

export interface MeetingsRepository {
  listMeetings(): Promise<Meeting[]>;
  getMeeting(id: string): Promise<Meeting | null>;
  saveMeeting(m: Meeting): Promise<void>;
  deleteMeeting(id: string): Promise<void>;
  getSettings(): Promise<Settings>;
  saveSettings(s: Settings): Promise<void>;
}
```
  - `formatDuration(sec: number): string` → `"7:32"` / `"1:04:10"`.
  - `formatRelativeDate(ms: number, now: number): string` → `"Just now"`, `"3h ago"`, `"Yesterday"`, or a date.
  - `useStore` (Zustand): `{ meetings, settings, loaded, load(), upsertMeeting(m), removeMeeting(id), updateSettings(s) }`, wired to the repository.

- [ ] **Step 1: Write failing tests for `format.ts`**

`src/lib/format.test.ts`:
```ts
import { formatDuration, formatRelativeDate } from "./format";

test("formatDuration formats mm:ss and h:mm:ss", () => {
  expect(formatDuration(32)).toBe("0:32");
  expect(formatDuration(452)).toBe("7:32");
  expect(formatDuration(3850)).toBe("1:04:10");
});

test("formatRelativeDate handles recent times", () => {
  const now = 1_000_000_000_000;
  expect(formatRelativeDate(now - 30_000, now)).toBe("Just now");
  expect(formatRelativeDate(now - 3 * 3600_000, now)).toBe("3h ago");
});
```

- [ ] **Step 2: Run tests, verify they fail**

Run: `yarn test src/lib/format.test.ts` — Expected: FAIL (module not found).

- [ ] **Step 3: Implement `src/lib/format.ts`**

```ts
export function formatDuration(sec: number): string {
  const s = Math.max(0, Math.floor(sec));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const r = s % 60;
  const mm = h > 0 ? String(m).padStart(2, "0") : String(m);
  return `${h > 0 ? h + ":" : ""}${mm}:${String(r).padStart(2, "0")}`;
}

export function formatRelativeDate(ms: number, now: number): string {
  const d = now - ms;
  if (d < 60_000) return "Just now";
  if (d < 3600_000) return `${Math.floor(d / 60_000)}m ago`;
  if (d < 86_400_000) return `${Math.floor(d / 3600_000)}h ago`;
  if (d < 172_800_000) return "Yesterday";
  return new Date(ms).toLocaleDateString();
}
```

- [ ] **Step 4: Run tests, verify they pass**

Run: `yarn test src/lib/format.test.ts` — Expected: PASS.

- [ ] **Step 5: Create `src/types.ts`**

Paste the full type block from the Interfaces section above.

- [ ] **Step 6: Create `src/lib/mockData.ts`**

Export `defaultSettings: Settings` (transcribeProvider `"openai"`, transcribeModel `"gpt-4o-transcribe"`, summaryProvider `"openai"`, summaryModel `"gpt-4o"`, defaultLanguage `"auto"`, empty apiKeys for all three providers) and `seedMeetings(): Meeting[]` returning 3 meetings: one `done` (English, full transcript alternating `You`/`Participants` + a summary with bullet-style action items), one `done` (mixed `bn-en` — transcript text mixes Bangla script and English words, summary written mixed), and one `processing` (empty transcript, null summary). Use fixed epoch timestamps (do not call `Date.now()` in module scope). Duration values realistic (e.g. 1520, 2705, 300 sec).

- [ ] **Step 7: Write failing test for the repository**

`src/lib/repository.test.ts`:
```ts
import { LocalStorageRepository } from "./repository";
import { defaultSettings } from "./mockData";

beforeEach(() => localStorage.clear());

test("saves and lists a meeting", async () => {
  const repo = new LocalStorageRepository();
  const m = { ...(await repo.listMeetings())[0] };
  await repo.saveMeeting({ ...m, id: "x1", title: "Test" } as any);
  const got = await repo.getMeeting("x1");
  expect(got?.title).toBe("Test");
});

test("returns default settings when none saved", async () => {
  const repo = new LocalStorageRepository();
  expect(await repo.getSettings()).toEqual(defaultSettings);
});
```

- [ ] **Step 8: Run test, verify it fails**

Run: `yarn test src/lib/repository.test.ts` — Expected: FAIL (module not found).

- [ ] **Step 9: Implement `src/lib/repository.ts`**

Implement `LocalStorageRepository implements MeetingsRepository`. On first `listMeetings()` when the `meetify.meetings` key is absent, seed from `seedMeetings()` and persist. Keys: `meetify.meetings` (JSON array), `meetify.settings` (JSON). `getSettings` returns `defaultSettings` when unset. All methods async (return `Promise.resolve(...)`). Export a singleton `repository = new LocalStorageRepository()`.

- [ ] **Step 10: Run test, verify it passes**

Run: `yarn test src/lib/repository.test.ts` — Expected: PASS.

- [ ] **Step 11: Create `src/store.ts` (Zustand)**

```ts
import { create } from "zustand";
import type { Meeting, Settings } from "./types";
import { repository } from "./lib/repository";

interface State {
  meetings: Meeting[];
  settings: Settings | null;
  loaded: boolean;
  load: () => Promise<void>;
  upsertMeeting: (m: Meeting) => Promise<void>;
  removeMeeting: (id: string) => Promise<void>;
  updateSettings: (s: Settings) => Promise<void>;
}

export const useStore = create<State>((set, get) => ({
  meetings: [],
  settings: null,
  loaded: false,
  load: async () => {
    const [meetings, settings] = await Promise.all([
      repository.listMeetings(),
      repository.getSettings(),
    ]);
    set({ meetings, settings, loaded: true });
  },
  upsertMeeting: async (m) => {
    await repository.saveMeeting(m);
    set({ meetings: [m, ...get().meetings.filter((x) => x.id !== m.id)] });
  },
  removeMeeting: async (id) => {
    await repository.deleteMeeting(id);
    set({ meetings: get().meetings.filter((x) => x.id !== id) });
  },
  updateSettings: async (s) => {
    await repository.saveSettings(s);
    set({ settings: s });
  },
}));
```

- [ ] **Step 12: Call `load()` on boot**

In `main.tsx`, after mounting, the app should trigger `useStore.getState().load()` once (or call `load()` in an `useEffect` inside `AppShell`). Wire it in `AppShell` via `useEffect(() => { if (!loaded) load(); }, [])`.

- [ ] **Step 13: Run the full test suite and build**

Run: `yarn test` then `yarn build` — Expected: all tests pass, clean `tsc` build.

- [ ] **Step 14: Commit**

```bash
git add -A
git commit -m "feat: domain types, formatters, store, seeded mock repository"
```

---

### Task 3: Record screen

**Files:**
- Modify: `src/screens/RecordScreen.tsx`
- Create: `src/components/LevelMeter.tsx` (animated audio-level bar)
- Create: `src/lib/useRecordingClock.ts` (hook: elapsed seconds while recording)
- Create: `src/screens/RecordScreen.css`
- Test: `src/lib/useRecordingClock.test.ts`

**Interfaces:**
- Consumes: `useStore` (`settings`, `upsertMeeting`), `formatDuration`, types.
- Produces:
  - `LevelMeter({ level, label })` — `level` 0..1, renders a labeled meter (`Mic` / `System`).
  - `useRecordingClock(active: boolean): number` — elapsed seconds; resets to 0 when `active` goes false→true; uses `setInterval`, cleaned up on unmount.

- [ ] **Step 1: Write failing test for `useRecordingClock`**

`src/lib/useRecordingClock.test.ts` — use `vi.useFakeTimers()` and `@testing-library/react`'s `renderHook`; assert elapsed is `0` initially, `3` after advancing 3000ms while active, and resets to `0` when toggled off then on.

- [ ] **Step 2: Run test, verify it fails**

Run: `yarn test src/lib/useRecordingClock.test.ts` — Expected: FAIL.

- [ ] **Step 3: Implement `useRecordingClock`**

Hook using `useState` + `useEffect` + `setInterval(1s)`; when `active` transitions to true, reset elapsed to 0; clear interval when inactive/unmount.

- [ ] **Step 4: Run test, verify it passes**

Run: `yarn test src/lib/useRecordingClock.test.ts` — Expected: PASS.

- [ ] **Step 5: Build `LevelMeter` component + CSS**

A horizontal meter: filled proportion = `level`, colored `--accent`→`--rec` gradient, with the label to the left. Smooth width transition.

- [ ] **Step 6: Build the Record screen UI**

Centered layout: large circular **Record** button (idle = accent ring + mic icon; recording = pulsing `--rec` with a stop-square). Below it: the elapsed timer (mono, large) via `useRecordingClock` + `formatDuration`. Two `LevelMeter`s (Mic, System) — while recording, animate levels with a mock oscillation (e.g. `Math.abs(Math.sin(elapsed + i))`-style using elapsed; do NOT call `Math.random()` at module scope). A subtle status line showing current default language + transcription provider from `settings`. Include a small note "Records your mic + system audio" and a first-run hint that Phase-1 recording is simulated.

- [ ] **Step 7: Wire start/stop to a simulated meeting**

On **Stop**: build a `Meeting` with a generated id (`"m" + elapsed + "-" + title length` style deterministic id, or `crypto.randomUUID()`), `status: "processing"`, `durationSec` = elapsed, `createdAt` from a captured `performance`/`Date` value obtained at click time (allowed in event handlers, not module scope), empty transcript, null summary, `audio` paths as placeholders. Call `upsertMeeting`, then navigate to `/library`. (Transition processing→done is faked in a later step/phase; for now it stays `processing`, which the Library/Detail screens render.)

- [ ] **Step 8: Verify in the running app**

Run: `yarn dev`. Expected: pressing Record starts the timer + animated meters and morphs the button; pressing Stop creates a new "processing" meeting and routes to Library.

- [ ] **Step 9: Run tests + build, then commit**

```bash
yarn test && yarn build
git add -A
git commit -m "feat: record screen with timer, level meters, simulated capture"
```

---

### Task 4: Library screen

**Files:**
- Modify: `src/screens/LibraryScreen.tsx`
- Create: `src/components/MeetingCard.tsx`
- Create: `src/components/StatusBadge.tsx`
- Create: `src/components/EmptyState.tsx`
- Create: `src/screens/LibraryScreen.css`

**Interfaces:**
- Consumes: `useStore` (`meetings`, `loaded`), `formatDuration`, `formatRelativeDate`, router `useNavigate`.
- Produces:
  - `StatusBadge({ status })` — colored pill: processing (amber, animated dot), done (green), error (red), recording (rec-red).
  - `MeetingCard({ meeting, onOpen })` — title, relative date, duration, language chip, status badge.
  - `EmptyState({ icon, title, hint, action? })` — reusable empty placeholder.

- [ ] **Step 1: Build `StatusBadge` + `EmptyState` + `MeetingCard`**

Presentational components using tokens. `MeetingCard` is a button/`role` element; whole card clickable, keyboard focusable.

- [ ] **Step 2: Build the Library screen**

Header ("Meetings") + count. If `!loaded` show a simple skeleton/spinner; if `meetings.length === 0` show `EmptyState` (icon `Mic`, hint "Start your first recording", action navigates to `/`). Otherwise a responsive list of `MeetingCard`s sorted by `createdAt` desc. Clicking a card → `navigate('/library/' + id)`.

- [ ] **Step 3: Verify in the running app**

Run: `yarn dev`. Expected: three seeded meetings visible with correct badges; a freshly recorded one appears at top as "processing"; empty state shows after deleting all (deletion added in Task 5, so verify empty state by temporarily clearing localStorage).

- [ ] **Step 4: Build + commit**

```bash
yarn build
git add -A
git commit -m "feat: library screen with meeting cards, status badges, empty state"
```

---

### Task 5: Meeting detail screen

**Files:**
- Modify: `src/screens/MeetingDetailScreen.tsx`
- Create: `src/components/TranscriptView.tsx`
- Create: `src/components/SummaryPanel.tsx`
- Create: `src/components/AudioPlayerMock.tsx`
- Create: `src/lib/exportMeeting.ts` (transcript+summary → markdown/plain text)
- Create: `src/screens/MeetingDetailScreen.css`
- Test: `src/lib/exportMeeting.test.ts`

**Interfaces:**
- Consumes: `useStore` (`meetings`, `removeMeeting`), router `useParams`/`useNavigate`, `formatDuration`.
- Produces:
  - `meetingToMarkdown(m: Meeting): string` — title, date, duration, then `## Summary` and `## Transcript` (each segment as `**Speaker** [mm:ss] text`).
  - `meetingToPlainText(m: Meeting): string`.
  - `TranscriptView({ segments })` — chronological, `You` vs `Participants` visually distinct (alignment/color), timestamp per segment.
  - `SummaryPanel({ summary })` — renders summary text with a "generated with X / Y" footnote; empty/processing state when `null`.
  - `AudioPlayerMock({ meeting })` — static transport UI (play/pause, scrubber, mic/system track toggle) — non-functional placeholder, clearly styled as preview.

- [ ] **Step 1: Write failing test for export**

`src/lib/exportMeeting.test.ts`: build a small `Meeting` and assert `meetingToMarkdown` contains the title, `## Summary`, `## Transcript`, and a `**You**` line with a `[0:00]`-style timestamp.

- [ ] **Step 2: Run test, verify it fails** — Run: `yarn test src/lib/exportMeeting.test.ts` — Expected: FAIL.

- [ ] **Step 3: Implement `src/lib/exportMeeting.ts`** using `formatDuration` for timestamps.

- [ ] **Step 4: Run test, verify it passes** — Expected: PASS.

- [ ] **Step 5: Build `TranscriptView`, `SummaryPanel`, `AudioPlayerMock`**

Speaker-separated transcript: `You` right-aligned/accent, `Participants` left-aligned/neutral, each with `[mm:ss]`. Summary panel renders text (preserve line breaks) + provider footnote.

- [ ] **Step 6: Build the Meeting detail screen**

Look up meeting by `:id` from the store; if missing show `EmptyState` + back link. Layout: header (title, date, duration, language, status, back button, delete button, an Export menu → Copy markdown / Copy plain text using `navigator.clipboard`). Body: `AudioPlayerMock`, then a two-column (summary + transcript) layout that collapses to one column on narrow widths. If `status === "processing"` show a processing state in place of transcript/summary. Delete → `removeMeeting` then navigate to `/library`.

- [ ] **Step 7: Verify in the running app**

Run: `yarn dev`. Expected: the English meeting shows a speaker-separated transcript + summary; the mixed Bangla/English meeting renders both scripts correctly; the processing meeting shows the processing state; Export copies markdown to clipboard; Delete removes it and returns to Library (and empty state now reachable).

- [ ] **Step 8: Test + build + commit**

```bash
yarn test && yarn build
git add -A
git commit -m "feat: meeting detail with transcript, summary, export, mock player"
```

---

### Task 6: Settings screen

**Files:**
- Modify: `src/screens/SettingsScreen.tsx`
- Create: `src/components/Select.tsx` (styled select)
- Create: `src/components/ApiKeyField.tsx` (masked input with show/hide)
- Create: `src/lib/providerCatalog.ts` (provider + model options)
- Create: `src/screens/SettingsScreen.css`
- Test: `src/lib/providerCatalog.test.ts`

**Interfaces:**
- Consumes: `useStore` (`settings`, `updateSettings`), types.
- Produces:
```ts
export const LANGUAGES: { value: Language; label: string }[];        // en/bn/bn-en/auto
export const TRANSCRIBE_PROVIDERS: { value: Provider; label: string; models: string[] }[]; // openai, gemini, elevenlabs
export const SUMMARY_PROVIDERS: { value: Exclude<Provider,"elevenlabs">; label: string; models: string[] }[]; // openai, gemini
export function modelsFor(list, provider): string[];
```
  - `Select({ label, value, options, onChange })`, `ApiKeyField({ provider, value, onChange })`.

- [ ] **Step 1: Write failing test for the catalog**

`src/lib/providerCatalog.test.ts`: assert `SUMMARY_PROVIDERS` has no `elevenlabs` entry; `TRANSCRIBE_PROVIDERS` includes all three; `modelsFor(TRANSCRIBE_PROVIDERS, "openai")` is non-empty.

- [ ] **Step 2: Run test, verify it fails** — Expected: FAIL.

- [ ] **Step 3: Implement `src/lib/providerCatalog.ts`**

OpenAI transcribe models `["gpt-4o-transcribe","whisper-1"]`; Gemini transcribe `["gemini-2.5-flash","gemini-2.5-pro"]`; ElevenLabs `["scribe_v1"]`. Summary: OpenAI `["gpt-4o","gpt-4o-mini"]`, Gemini `["gemini-2.5-flash","gemini-2.5-pro"]`. Languages with human labels.

- [ ] **Step 4: Run test, verify it passes** — Expected: PASS.

- [ ] **Step 5: Build `Select` + `ApiKeyField`**

`ApiKeyField`: password-type input, show/hide eye toggle (lucide `Eye`/`EyeOff`), placeholder hints the format; a note that keys are stored locally now and will move to the OS keychain later.

- [ ] **Step 6: Build the Settings screen**

Sections: **Transcription** (provider select → model select, models react to provider), **Summary** (provider select limited to OpenAI/Gemini → model select), **Language** (default language select), **API keys** (one `ApiKeyField` per provider). Changing the transcription/summary provider resets its model to that provider's first model if the current one is invalid. A single source of truth: local form state initialized from `settings`, persisted via `updateSettings` on change (debounced or on blur). Guard against `settings === null` (loading).

- [ ] **Step 7: Verify in the running app**

Run: `yarn dev`. Expected: selecting Gemini for transcription updates the model list; summary provider never offers ElevenLabs; entering an API key + reloading keeps it; the Record screen's status line reflects the newly chosen language/provider.

- [ ] **Step 8: Test + build + commit**

```bash
yarn test && yarn build
git add -A
git commit -m "feat: settings screen with provider/model/language/api-key config"
```

---

### Task 7: Polish pass — states, motion, accessibility, consistency

**Files:**
- Modify: token/global CSS and any screens/components needing refinement.
- Create: `src/components/Toast.tsx` (lightweight toast for actions like "Copied")

**Interfaces:**
- Produces: `useToast()` / `<ToastHost/>` — minimal transient notifications.

- [ ] **Step 1: Add toasts** and use them for Export "Copied", Delete, and Settings "Saved".
- [ ] **Step 2: Motion + focus polish** — consistent hover/active/focus-visible states, subtle enter transitions on route change and cards, reduced-motion media query respected.
- [ ] **Step 3: Empty/loading/error coverage** — ensure Library, Detail, and Settings each handle loading + empty + missing gracefully; add an `error`-status visual to the detail screen (message + a disabled "Retry" placeholder for the future processing pipeline).
- [ ] **Step 4: Cross-check both themes** — walk every screen in light and dark; fix any low-contrast tokens.
- [ ] **Step 5: Keyboard pass** — Tab order sane across all screens; Record button activatable via Enter/Space; card grid navigable.
- [ ] **Step 6: Final verification** — Run `yarn test` (all green) and `yarn build` (clean). Manually walk the full flow: record → processing meeting → open → export → delete → settings change reflected on record screen, in both themes.
- [ ] **Step 7: Commit**

```bash
git add -A
git commit -m "feat: polish — toasts, motion, a11y, theme + empty/error states"
```

---

## Self-Review Notes

- **Spec coverage:** Record/Library/Detail/Settings screens (spec §4) → Tasks 3–6. Two-track speaker labels You/Participants (§3, §4) → types + TranscriptView. Configurable transcription/summary providers with ElevenLabs excluded from summary (§3) → Task 6 catalog + test. Language options incl. mixed Bangla+English (§3) → catalog + mock data. Per-user key storage (§3) → ApiKeyField (localStorage now, keychain later — noted). Theme-aware + polished UI (§6) → Tasks 1 & 7. Async repository so real Tauri persistence swaps in unchanged (§4) → Task 2 interface.
- **Deferred to later phases (out of scope here, by design):** real mic/system audio capture (macOS ScreenCaptureKit / Windows WASAPI), real provider HTTP calls, keychain, real audio playback, processing→done transition. The UI renders every state these will produce.
- **Determinism:** plan forbids `Date.now()`/`Math.random()` at module scope (mock data uses fixed timestamps) so tests stay stable; real-time values are read only inside event handlers/effects.
