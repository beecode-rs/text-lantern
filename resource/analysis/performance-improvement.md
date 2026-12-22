# Text Lantern: battery, CPU and memory analysis

Scope: macOS menu bar app (Electron 44, React 18, Tailwind 4). Static code review only, no runtime profiling was done. Every finding cites `file:line` relative to the repository root. Estimates are marked as estimates and should be confirmed with the measurement plan at the end.

## 1. Summary

The app is already quiet at idle: there is no polling loop, no periodic update check, no file watcher, no tray animation, and the tray icon is rendered once and cached. The real costs are:

1. Resources kept alive forever after first use: the Kokoro ONNX model in the main process and the Piper Python server child process, both prewarmed at startup.
2. Two Web Audio `AudioContext`s in the hidden renderer that are created on first use and never suspended or closed.
3. Short but intense bursts during work: 10 ms file polling while macOS `say` synthesizes, 4 KB audio IPC frames, and unthrottled download progress IPC.
4. Settings sliders that persist settings, re-register all global shortcuts and rebuild the tray menu on every input event.
5. No `powerMonitor` handling at all (no suspend, resume, lock or battery awareness).

## 2. Animations

### 2.1 What exists

| Location | Animation | When it runs |
|---|---|---|
| `src/main/lib/tray.ts:45-59`, `src/main/lib/tray.ts:67-77` | Tray icon swaps between outline and filled image | Once per state change (reading or not). No timer, no frames. |
| `src/main/util/tray-icon-image-util.ts:170-184` | Icon bitmaps (28x20, 3x3 supersampling) generated in JS | Once per color scheme, then cached. Regenerated only on `nativeTheme` `updated` (`src/main/lib/tray.ts:19-21,33`). |
| `src/renderer/src/component/now-playing.tsx:112-113` | Tailwind `animate-spin` on `Loader2` | While TTS state is LISTENING or SYNTHESIZING. |
| `src/renderer/src/component/settings/general-tab-permissions.tsx:197` | Tailwind `animate-pulse` on a 2x2 px dot | While permission status is `checking` (one `osascript` round trip). |
| `src/renderer/src/component/settings/piper-page.tsx:138`, `src/renderer/src/component/settings/download-tab-search.tsx:110` | `animate-spin` | During install / search only. |

There is no breathing, glow, `requestAnimationFrame`, canvas, or `setInterval` driven icon cycling anywhere in `src/`. The "pulse" in the requested scope maps only to the permission badge above.

### 2.2 Cost estimate

- Tray: negligible. Two `setImage` calls per utterance with prebuilt `NativeImage`s, template images so macOS handles tinting.
- `animate-spin` / `animate-pulse`: these are CSS animations (transform and opacity). They run on the compositor thread and do not trigger layout or main thread paint, but Chromium still produces a compositor frame on every vsync (60 Hz, or up to 120 Hz on ProMotion panels) for as long as they are mounted.
- Important interaction: the main window sets `backgroundThrottling: false` (`src/main/app-boot/init/main-window-life-cycle.ts:65`) and the window normally lives hidden (`shouldStartHidden: true` default in `src/main/util/constants.ts:38`, close-to-tray hides it at `src/main/app-boot/init/main-window-life-cycle.ts:78-81`). With throttling disabled, Electron keeps the page in the visible state, so the spinner in `NowPlaying` can keep the compositor ticking even when nobody can see it. The cost is bounded by synthesis time: usually sub-second, but a cold Piper start can take up to 15 s per attempt and 3 attempts (`src/main/util/constants.ts:143-146`), and a cold Kokoro model load also takes seconds.
- At true idle, `NowPlaying` renders nothing (`src/renderer/src/component/now-playing.tsx:110`), so no animation runs.

### 2.3 Smooth pulse versus discrete blink

- Replacing `animate-spin`/`animate-pulse` with CSS `steps()` would not reliably save power: Chromium keeps the animation ticking on every frame and only the visual output is quantized.
- A JS class toggle every 500 to 1000 ms (one `setInterval`, toggle `opacity-50`) produces 1 to 2 frames per second instead of 60 to 120. This is a real saving, at the price of a less fluid indicator and one timer wakeup per toggle.
- A finite animation (`animation-iteration-count: 3`) also stops frame production after it ends, but the spinner here represents an open ended wait, so it does not fit.
- The best option for this app is to not animate at all when the document is not visible. Since `backgroundThrottling: false` masks visibility, the main process has to tell the renderer whether the window is shown (`BrowserWindow` `show` / `hide` events), or the renderer can check `document.hasFocus()` / a pushed `window:visible` flag.
- Do not add a blinking tray icon. The current static filled/outline swap is already the cheapest possible "reading" indicator. A tray blink would add one timer wakeup and one menu bar redraw per toggle for the whole reading duration.

Verdict: low impact overall (only during short work bursts), but cheap to fix. See P7.

## 3. Other CPU and memory hot spots

### 3.1 Long lived engines (memory, idle CPU)

- Kokoro: `src/main/lib/kokoro/kokoro-provider.ts:92-106` loads `KokoroTTS.from_pretrained(..., { device: 'cpu', dtype: 'q8' })` into the Electron main process and caches it in `_ttsPromise` forever. It is only released in `dispose()` (`src/main/lib/kokoro/kokoro-provider.ts:70-84`), which runs at app shutdown (`src/main/app-boot/init/tts-life-cycle.ts:40`). The quantized model file alone is 92,361,116 bytes (`src/main/util/constants.ts:89`); resident memory with the ONNX runtime is expected to be a multiple of that (estimate, measure with `app.getAppMetrics()` / Activity Monitor).
- Piper: `src/main/lib/piper/server.ts:206-265` spawns a long lived Python process (`venvPython` + server script) holding the ONNX voice model. It is killed only on model switch (`src/main/lib/piper/server.ts:297-299`), on cancel timeout (`src/main/lib/piper/server.ts:340-344`) or on dispose. An idle Python process is near zero CPU but holds tens to hundreds of MB (estimate).
- Prewarm at boot: `src/main/app-boot/init/tts-life-cycle.ts:28-30,59-64` calls `prewarmVoice` for the first bound voice of each provider (`src/main/business/service/tts-service.ts:47-60`). So with Kokoro and Piper bindings configured, both engines are loaded at login even if the user never reads anything that session.

### 3.2 Hidden renderer and Web Audio

- The hidden `BrowserWindow` is kept alive on purpose: it is the audio player (`StreamPlayer` in `src/renderer/src/component/now-playing.tsx:15-16,32-53`). Main checks `_isPlayerReady` before streaming (`src/main/business/service/tts-service.ts:308-311`). Destroying it would break playback, so it must stay.
- `backgroundThrottling: false` (`src/main/app-boot/init/main-window-life-cycle.ts:65`) disables timer and animation throttling for that renderer permanently. At idle nothing ticks, so the cost is only realised when something animates or a timer runs (see 2.2 and the beeper below).
- `StreamPlayer` creates an `AudioContext` lazily (`src/renderer/src/lib/stream-player.ts:91-100`) and `WaitingBeeper` creates a second, separate one (`src/renderer/src/lib/waiting-beeper.ts:79-83`). Neither is ever `suspend()`ed or `close()`d. `stop()` (`src/renderer/src/lib/stream-player.ts:74-89`) and `onDone` (`src/renderer/src/lib/stream-player.ts:102-115`) leave the context running. A running `AudioContext` keeps Chromium's audio rendering thread pulling (silent) buffers from an open CoreAudio output stream. After the first utterance this likely persists for the rest of the session (verify with `powermetrics` and Activity Monitor "Idle Wake Ups" on the Text Lantern Helper (Renderer) process).
- `WaitingBeeper` uses `setInterval(1200 ms)` (`src/renderer/src/lib/waiting-beeper.ts:45-50`) only while waiting for audio, and is stopped correctly (`src/renderer/src/component/now-playing.tsx:67-81`). Fine.

### 3.3 Polling during synthesis

- macOS `say` output is tailed by polling the WAV file every 10 ms: `filePollIntervalMs: 10` (`src/main/util/constants.ts:100`), loop at `src/main/lib/mac-os/speech.ts:350-371`, each tick does a synchronous `fs.readSync` on the main thread (`src/main/lib/mac-os/speech.ts:374-390`). That is about 100 main process wakeups per second for the lifetime of the `say` process. It stops correctly when the utterance ends (`src/main/lib/mac-os/speech.ts:183-187`, `src/main/lib/mac-os/speech.ts:359-361`). One audio frame is 4096 bytes, about 93 ms at 22,050 Hz 16 bit mono (`src/main/util/constants.ts:104,166`), so a 10 ms poll is roughly 9x finer than needed.
- Selection copy: the JXA script polls the pasteboard every 10 ms for up to 1000 ms (`src/main/util/constants.ts:156-158`, `src/main/lib/selection.ts:323-337`). Bounded per shortcut press, runs in a short lived `osascript` process. Low impact.
- `prepareVoice` spawns a `say` process at each shortcut press, discarded after 5 s if unused (`src/main/lib/mac-os/speech.ts:124-137`, `src/main/util/constants.ts:107`). Bounded and intentional for latency.

### 3.4 IPC chatter

- Audio frames: `TtsService._emitFrames` splits PCM into 4096 byte frames (`src/main/business/service/tts-service.ts:413-426`) and each frame becomes one `tts:audioChunk` IPC message (`src/main/controller/ipc-controller.ts:348-350`) plus one `Float32Array` conversion, one `AudioBuffer` and one `AudioBufferSourceNode` in the renderer (`src/renderer/src/lib/stream-player.ts:30-64`). That is about 11 messages per second of audio at 22,050 Hz, 8 at 16 kHz (Piper default), 12 at 24 kHz (Kokoro, `src/main/lib/kokoro/kokoro-provider.ts:23`). Since synthesis runs faster than realtime, they arrive in bursts. Also `Buffer.concat` on every incoming chunk (`src/main/business/service/tts-service.ts:413-415`).
- Download progress: Kokoro and Piper downloads call `onProgress` for every network chunk (`src/main/lib/kokoro/engine.ts:165-167`, `src/main/lib/piper/engine.ts:378-380`), forwarded unthrottled as `models:progress` IPC (`src/main/controller/ipc-controller.ts:107-108,124-128`) and applied with a Zustand `set` that creates a new `downloads` object (`src/renderer/src/store/models.ts:152`), re-rendering subscribers. For the 92 MB Kokoro model that is thousands of messages and renders. The update downloader does the same per chunk (`src/main/business/service/update-service.ts:155-162,514-516`).
- Download writes ignore backpressure: `out.write()` return value is not checked (`src/main/lib/kokoro/engine.ts:165`, `src/main/lib/piper/engine.ts:378`). If the network outpaces the disk, buffered data grows in memory. Low risk on SSDs.

### 3.5 Settings write amplification

- `Slider` calls `onChange` on every `input` event during a drag (`src/renderer/src/component/ui/slider.tsx:30-32`). Callers persist immediately: `update({ rate: v })` (`src/renderer/src/component/settings/general-tab-speech.tsx:31-32`), `update({ loadingBleepDelayMs: v })` (`src/renderer/src/component/settings/general-tab-speech.tsx:73-74`), `setBinding(... rateOverride ...)` (`src/renderer/src/component/settings/languages.tsx:277-278`).
- Each settings change triggers a synchronous `fs.writeFileSync` of the whole settings JSON (`src/main/dal/settings-dal.ts:298`) and the change listener at `src/main/controller/ipc-controller.ts:375-380`: `globalShortcut.unregisterAll()` plus re-register all (`src/main/lib/shortcuts.ts:9-42`), full tray menu rebuild (`src/main/lib/tray.ts:38-43`), history prune, and a `settings:changed` broadcast. A single slider drag can do this dozens of times. Only during interaction, but it is wasted disk IO and main thread work, and briefly unregistering shortcuts in a loop is fragile.

### 3.6 Focus driven work

- The Permissions tab spawns an `osascript` probe on mount, on every window `focus`, and on `visibilitychange` (`src/renderer/src/component/settings/general-tab-permissions.tsx:39-60`, probe at `src/main/lib/selection.ts:294-308`). Focus and visibility can both fire for one return to the window, giving two process spawns. Low impact.
- Models page reloads on each `focus` (`src/renderer/src/component/settings/models.tsx:40-48`). Low impact.

### 3.7 Things checked and found fine

- History is bounded by `historyLimit` (default 5) on load and add (`src/main/dal/history-dal.ts` `init` and `add`, `src/main/util/constants.ts:26`).
- stderr buffers are tail capped (`src/main/lib/piper/server.ts:230`, `src/main/lib/mac-os/speech.ts:271-273`).
- Listeners are torn down: tray `nativeTheme` listener (`src/main/lib/tray.ts:61-65`), IPC teardown list (`src/main/controller/ipc-controller.ts:392-415`), `NowPlaying` effect cleanup (`src/renderer/src/component/now-playing.tsx:57-64`), status listener (`src/main/app-boot/init/tts-life-cycle.ts:35-39`).
- Update check runs once at startup with a 10 s timeout (`src/main/app-boot/init/update-check-life-cycle.ts:11-18`, `src/main/business/service/update-service.ts:266-268`). No periodic polling.
- Model install log array grows during one install (`src/renderer/src/store/models.ts:70-71`) but is reset at each install (`src/renderer/src/store/models.ts:109`). Low.
- No file watchers, no OCR, no image processing besides the one off tray bitmap.

## 4. Sleep, resume and power source

- There is no `powerMonitor` usage anywhere in `src/` (no `suspend`, `resume`, `lock-screen`, `on-battery`, `on-ac`, `thermal-state-change`).
- Timers: the only repeating timers are the 10 ms `say` poll and the 1200 ms beeper, both only while working. Node and Chromium timers do not replay missed ticks after sleep, so no wake burst is expected. There is no periodic network call, so no failing retries on wake either.
- Mid utterance sleep: nothing stops playback or synthesis. The `say` child, the Piper child and the `AudioContext` are frozen with the system and continue on wake, so the app may resume reading a sentence mid way after the lid is opened. The TTS status stays READING until playback ends. Whether that is desirable is a product decision.
- Piper startup timeout (`src/main/lib/piper/server.ts:267-273`) racing a sleep: if sleep happens during a cold start, the timeout and the child resume together; the retry loop (`src/main/lib/piper/server.ts:283-309`) covers spurious failures. Acceptable.
- Global shortcuts are registered once and on settings change (`src/main/lib/shortcuts.ts:9-42`); there is no re-registration on resume. No evidence in code that this breaks, but there is no recovery path either.
- Long sessions never re-check for updates because the check only runs at boot.
- No battery versus AC adaptation: engines are prewarmed and kept resident regardless of power source.

## 5. Proposals

Effort: S (under 2 h), M (half day), L (1 to 2 days).

### P1. Suspend Web Audio when idle (High, S)

- Where: `src/renderer/src/lib/stream-player.ts:74-115`, `src/renderer/src/lib/waiting-beeper.ts:31-34,79-83`.
- Current: two `AudioContext`s, never suspended after first use.
- Change: after `onDone` fires or `stop()` is called, schedule `ctx.suspend()` after a short grace period (for example 3 s, cancelled if `prepare()`/`start()` runs). `prepare()` (`src/renderer/src/lib/stream-player.ts:14-17`) already calls `resume()` when status turns LISTENING, so latency is hidden. Do the same in `WaitingBeeper.stop()`. Optionally share one context between player and beeper.
- Savings: removes the continuous audio render thread and open output stream at idle after the first read, which is the most likely remaining idle wakeup source.
- Functionality: preserved. Trade-off: a few ms of `resume()` latency, already overlapped with selection grabbing.

### P2. Idle unload of Kokoro and Piper (High memory, M)

- Where: `src/main/lib/kokoro/kokoro-provider.ts:70-106`, `src/main/lib/piper/server.ts:346-349`, `src/main/business/service/tts-service.ts:47-60`.
- Current: both engines stay resident for the whole session.
- Change: after N minutes without synthesis (configurable, for example 10 min), call the existing `dispose()` paths (Kokoro: `tts.model.dispose()` and drop `_ttsPromise`; Piper: `_dispose()`). Reset the timer on each `synthesize`. The next read reloads through the existing `ensureReadyForVoice` path.
- Savings: frees the Kokoro ONNX session from the main process and the whole Piper Python process (likely hundreds of MB combined, measure).
- Functionality: preserved. Trade-off: the first read after the idle window pays a cold start (seconds). Could be made a setting ("Keep voices loaded").

### P3. Battery aware prewarm (Medium, S)

- Where: `src/main/app-boot/init/tts-life-cycle.ts:28-30,59-64`.
- Current: prewarms all bound providers at boot.
- Change: skip prewarm when `powerMonitor.isOnBatteryPower()` is true, or defer it until first shortcut press. Combined with P2, use a shorter idle timeout on battery.
- Savings: avoids loading models at login on battery when the user might not read anything.
- Functionality: preserved. Trade-off: first read on battery is cold.

### P4. Debounce settings writes from sliders (Medium, S)

- Where: `src/renderer/src/component/ui/slider.tsx:30-32` and callers at `src/renderer/src/component/settings/general-tab-speech.tsx:31-32,73-74`, `src/renderer/src/component/settings/languages.tsx:277-278`; listener at `src/main/controller/ipc-controller.ts:375-380`.
- Current: every input event writes the settings file, re-registers all shortcuts and rebuilds the tray menu.
- Change: keep local slider state for display, commit on `pointerup`/`change` or debounce 200 to 300 ms. Additionally in main, only re-register shortcuts when shortcut related fields changed and only rebuild the tray menu when `languageBindings` changed.
- Savings: dozens of sync disk writes and shortcut churn per drag reduced to one.
- Functionality: preserved; the value shown while dragging still updates live.

### P5. Relax the `say` file poll (Medium, S)

- Where: `src/main/util/constants.ts:100`, loop at `src/main/lib/mac-os/speech.ts:350-371`.
- Current: 10 ms, about 100 wakeups per second during macOS synthesis.
- Change: 30 to 40 ms. Optionally start at 10 ms until the WAV header and first frame are seen, then back off.
- Savings: about 3x to 4x fewer main process wakeups during macOS voice synthesis.
- Functionality: preserved. A 40 ms delay is under half of one 93 ms audio frame; with the adaptive variant first audio latency is unchanged.

### P6. Throttle download progress IPC and respect backpressure (Medium during downloads, S)

- Where: `src/main/lib/kokoro/engine.ts:155-171`, `src/main/lib/piper/engine.ts:368-384`, `src/main/controller/ipc-controller.ts:107-108,124-128`, `src/main/business/service/update-service.ts:155-162`.
- Current: one IPC message and one store update per network chunk.
- Change: emit progress at most every 100 to 250 ms or every 1 percent; always emit the final 100 percent. Await `drain` when `out.write()` returns false.
- Savings: thousands of IPC messages and React renders per large download reduced to a few hundred; bounded memory on slow disks.
- Functionality: preserved; progress bar still smooth to the eye.

### P7. Stop spinners when the window is hidden (Low, S)

- Where: `src/renderer/src/component/now-playing.tsx:112-113`, `src/main/app-boot/init/main-window-life-cycle.ts:65,73-84`.
- Current: `animate-spin` may keep producing compositor frames in the hidden window because throttling is disabled.
- Change: forward `show`/`hide` window events to the renderer and render a static `Loader2` (no `animate-spin`) while hidden. If a visible indicator must "blink", use a JS class toggle at 500 to 1000 ms rather than CSS `steps()`. Leave the tray icon static.
- Savings: removes 60 to 120 frames per second during synthesis while hidden, which is the common case for a menu bar app.
- Functionality: preserved; the spinner still animates whenever the window is visible.

### P8. Larger audio frames after the first (Low, S)

- Where: `src/main/util/constants.ts:166`, `src/main/business/service/tts-service.ts:413-426`.
- Current: 4096 byte frames, about 8 to 12 IPC messages and `AudioBufferSourceNode`s per second of audio.
- Change: keep the first frame at 4096 bytes for latency, then use 16 to 32 KB frames.
- Savings: 4x to 8x fewer IPC messages and Web Audio node allocations during reading.
- Functionality: preserved. Trade-off: `stop()` granularity is unchanged since the renderer stops all scheduled sources (`src/renderer/src/lib/stream-player.ts:79-87`).

### P9. Add `powerMonitor` handling (Low to Medium, M)

- Where: new listeners, natural home is `src/main/app-boot/init/tts-life-cycle.ts`.
- Change: on `suspend` (and optionally `lock-screen`) call `ttsServiceSingleton().stop()` so reading does not resume mid sentence on wake, and so the `say`/Piper work is cancelled. On `resume`, optionally re-run `shortcutsSingleton().registerAll()` as a cheap safety net and schedule a non blocking update check if the last one is older than 24 h. On `on-battery`/`on-ac`, adjust P2/P3 behaviour.
- Savings: no wasted synthesis while asleep, predictable state on wake.
- Functionality: trade-off, reading is interrupted by sleep instead of continuing on wake. Make it a setting if needed.

### P10. Reconsider `backgroundThrottling: false` (Low, needs testing, S)

- Where: `src/main/app-boot/init/main-window-life-cycle.ts:65`.
- Current: throttling disabled for the always alive audio renderer.
- Change: test with throttling enabled. Chromium does not throttle audible pages and IPC delivery is not timer based, so playback may be unaffected. Risk: the 1200 ms beeper interval (`src/renderer/src/lib/waiting-beeper.ts:47-49`) could be aligned to 1 s buckets before audio starts, and the renderer may get lower scheduling priority, adding latency to the first chunk. Only adopt if first audio latency and beeper timing measure unchanged. P1 and P7 capture most of the benefit without this risk.

### P11. Deduplicate permission probes on focus (Low, S)

- Where: `src/renderer/src/component/settings/general-tab-permissions.tsx:39-60`.
- Change: coalesce `focus` and `visibilitychange` into one probe (skip if a probe ran in the last 1 to 2 s or is in flight).
- Savings: one fewer `osascript` spawn per window activation on that tab.
- Functionality: preserved.

## 6. Phased plan

1. Phase 1, quick wins (about 1 day): P1, P4, P5, P6, P11. No behaviour change visible to users.
2. Phase 2, resource lifecycle (1 to 2 days): P2, P3, P9 (with a setting for idle timeout and "stop on sleep").
3. Phase 3, polish and experiments: P7, P8, then P10 only if measurements justify it.

## 7. How to measure before and after

- Activity Monitor, Energy tab: record "Energy Impact", "Avg Energy Impact" and "Idle Wake Ups" for Text Lantern and each Text Lantern Helper process in three scenarios: (a) 10 min idle after launch, (b) 10 min idle after one read, (c) during a 60 s read with each provider. Memory tab: "Memory" and "Real Mem" for the main process and the `python` child.
- `sudo powermetrics --samplers tasks --show-process-energy -i 1000 -n 60`: per process energy and wakeups per second; compare scenario (b) before and after P1, and scenario (c) for macOS voices before and after P5.
- `app.getAppMetrics()`: log CPU percent, idle wakeups per second and `memory.workingSetSize` per process every 10 s in a dev build, to quantify P2 (memory drop after idle timeout) and P1.
- `process.memoryUsage()` in the main process before and after Kokoro load and dispose.
- Chrome DevTools Performance panel on the renderer (open with the window shown): record during synthesis to confirm compositor frames from `animate-spin` (P7), and during a model download to count `models:progress` driven renders (P6). The Rendering panel "Frame Rendering Stats" overlay shows frames per second.
- For P4: count `settings.json` writes with `sudo fs_usage -w -f filesys | grep settings.json` while dragging a slider.
- For P9: close the lid during a read, wake, and confirm status returns to IDLE and no audio resumes.
