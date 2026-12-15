# Feature details

Deep detail on every Text Lantern feature — settings, edge cases, and how
things work under the hood. For the short list, see the
[README](../../README.md).

## Voices and languages

<img src="../screenshots/languages-global-shortcuts.png" height="480" alt="Languages screen" />

The app ships with two language bindings:

| Language | Default voice | Source |
|----------|---------------|--------|
| Serbian (`sr`) | `sr_Marko_medium` | phantom9623/piper-serbian-tts |
| English (`en`) | `en_US-lessac-medium` | rhasspy/piper-voices |

In the **Languages** section each language is one row: choose the voice that
reads it, the global shortcut that triggers reading, and a per-language speed.
Add any recognized language (the full list lives in
`src/shared/language/languages-raw.ts`), then pair it with an installed voice.
Each language and each shortcut may be used only once; conflicts are flagged.

Both Cyrillic and Latin Serbian input are supported by the Serbian voice.

**Interchangeable languages.** Serbian, Croatian, Bosnian and Montenegrin
(`sr`, `hr`, `bs`, `me`) form one group, because they are almost identical. In
the **Languages** voice menu a voice of any of them is offered for all four:
a Croatian voice can read Serbian, and the other way round. Auto-detect
follows the same rule, since it cannot tell these languages apart reliably.

**Auto-detect** (its own shortcut, and the tray's default action) detects the
language from the selected text (via
[tinyld](https://github.com/komodojp/tinyld)) and reads it with the matching
binding's voice. When the detected language has no binding, a binding of an
interchangeable language is used if there is one, and otherwise the default
(fallback) binding: the first binding until you pick another.

**Add more voices** (any from
[rhasspy/piper-voices](https://huggingface.co/rhasspy/piper-voices)) in the
Models section — some natural English options: `en_US-lessac-medium` (default),
`en_US-ryan-high` (male), `en_US-amy-medium` (female), `en_GB-cori-high`
(British), `en_GB-alan-medium` (male, British).

### Adding custom languages

The list of **recognized languages** shown in the UI can be extended via the
`languages` environment variable (a JSON array of `{ code, name }` objects,
each with an optional `group` for languages that accept each other's voices).
The full behavior — name overrides, appending, case-normalization, invalid-JSON
fallbacks — is documented in
[development.md](development.md#environment-variables). Listing a language does
not install a voice for it; voices are resolved from what is installed or
downloaded at runtime.

## The two engines

- **[Piper](https://github.com/rhasspy/piper)** neural voices — it ships with a
  **Serbian** voice
  ([phantom9623/piper-serbian-tts](https://huggingface.co/phantom9623/piper-serbian-tts),
  `sr_Marko_medium`) and a natural **English** voice
  (`en_US-lessac-medium`), and you can add any other Piper voice. The Python
  `piper-tts` engine is installed and managed by the app in a private
  virtualenv (needs `python3` 3.9+ on your machine).
- **[Kokoro](https://github.com/hexgrad/kokoro)** (via
  [kokoro-js](https://github.com/hexgrad/kokoro-js)) — pure-JavaScript
  inference, no Python needed; all Kokoro voices share one ~88 MB model that
  downloads on first use.

On first launch, the **Models** section shows the engines as not installed.
Click **Install engine** — the app creates the virtualenv, installs
`piper-tts`, and downloads the default Serbian + English voices. Voices and
engines live in the app's userData folder, never inside the installation, so
they survive updates.

## macOS system voices (Speak Selection)

On macOS a third voice source sits next to Piper and Kokoro: the voices that
come with macOS, the same ones the system's **Speak Selection** feature
(Option+Esc) uses. There is nothing to download. Pick one under
**Models → macOS**, pair it with its language in **Languages**, and read with
your shortcut as with any other voice.

The text goes through the same pipeline first: the selection is grabbed, the
[text cleaner](#the-text-cleaner) runs, and the character cap is applied.
Only then is the result handed to macOS, which turns it into audio with the
`say` tool; Text Lantern plays that audio itself, like it does for Piper and
Kokoro.

**Start and end of a reading.** `say` needs a moment to load a voice before it
can speak, so Text Lantern already starts it the moment you press the shortcut,
before the selection has even been read, and hands it the text afterwards. When
the language is detected automatically, the voice of the language from your
previous reading is prepared; if the new text turns out to be in another
language, `say` is simply started again with the right voice. A reading counts
as finished only when the last sample has actually been played, so the final
word is never cut off, Bluetooth headphones or not.

**Supported languages.** macOS ships voices for about 40 languages, which
makes for a long list. Under **Models → macOS**, **Supported languages**
limits the macOS voices to the languages you tick. Only those voices are then
offered in the Models lists and in the Languages voice menu. All languages
are selected by default. **All languages** restores the full list, and **No
languages** unticks every language, so no macOS voice is offered until you
tick a language again. The restriction only hides voices: a binding that
already uses a macOS voice keeps working, also for a language you untick
later.

**Play sample.** Every macOS voice has a play button that reads a fixed line
with that voice: "This is a test for the Mac native voice, <voice name>."
It plays at your reading-speed setting, appears in the regular Now Playing
bar (so Stop interrupts it), and never lands in the History.

- The voice marked **system voice** is the one macOS uses for Speak
  Selection. At `1.0` it reads at the rate set in System Settings →
  Accessibility → Spoken Content; every other voice uses a default of about
  180 words per minute. Higher and lower multipliers scale that rate.
- macOS also lists voices whose data is not downloaded yet. Until they are
  added under Spoken Content → System Voice → Manage Voices, macOS reads them
  with the system voice instead.
- Apple ships no Serbian system voice. Pick the Croatian one for Serbian: the
  four languages accept each other's voices (see
  [Voices and languages](#voices-and-languages)).
- macOS labels its Norwegian voices `nb` (Bokmål) and `nn` (Nynorsk). They are
  listed under Norwegian, the language the app and the detector use.
- The voices are listed when the app starts and refreshed every 30 seconds,
  so voices added in System Settings show up without a restart.
- Backup files do not carry the list of system voices. A binding that uses
  one needs that voice installed on the Mac the backup is restored to.

Option+Esc itself stays a macOS feature and always reads the raw selection.
To get the text cleaner involved, use a Text Lantern shortcut instead.

## Models section

<img src="../screenshots/models-all-voices.png" height="480" alt="Models screen — installed voices" />

Lists installed voices across the engines, filterable by All voices / Piper /
Kokoro / macOS (macOS only); voices used by a language are marked "in use",
and each downloaded voice can be deleted. The **macOS** filter lists the
system voices with a **Supported languages** selection and a play button per
voice; they are managed by macOS, so the app offers no download or delete
for them.

<img src="../screenshots/models-piper-search.png" height="480" alt="Models screen — Piper search" />

Download more Piper voices three ways: search the whole Piper voice library,
paste a voice file URL, or pick from the app's favorites.

<img src="../screenshots/models-kokoro.png" height="480" alt="Models screen — Kokoro voices" />

Browse and download Kokoro voices in-app (one shared ~88 MB model).

## Shortcuts

Each language binding has its own global shortcut, and **auto-detect** and
**Stop** have their own shortcuts too. Each shortcut can be bound only once;
conflicts are flagged in the Languages section. On macOS, reading the
selection needs the app to have **Accessibility** permission (System Settings →
Privacy & Security → Accessibility).

Reading works by sending a Cmd+C (macOS) to copy the selected text; the
clipboard is saved and restored around the grab, so your clipboard isn't
disturbed.

A few apps copy the selection by themselves and leave Cmd+C with nothing to
do. [Tmux Companion](https://github.com/beecode-rs/tmux-companion) is one of
them: releasing the mouse already puts the selected text on the clipboard, and
the terminal has no selection of its own for Cmd+C to copy. For such apps
(`textSelection.selfCopyingApp` in `src/main/util/constants.ts`), Text Lantern
still sends Cmd+C but waits only a fraction of its usual second; when the
clipboard did not change by then, it reads the text that was already on the
clipboard. Reading from these apps therefore starts a little later than from
other apps, and pressing the shortcut there with nothing selected reads
whatever was copied last.

## Speech settings

<img src="../screenshots/settings-spleech.png" height="480" alt="Speech settings" />

In **Settings → Speech**:

- **Reading-speed multiplier** — `2.0` reads twice as fast, `1.0` is normal,
  `0.5` half speed. It is inverted to Piper's `--length-scale` (`1 / speed`)
  at the engine; for a macOS system voice it scales the voice's words per
  minute. A per-language speed can override the global value.
- **Loading bleep** — a short sound while the engine prepares the audio.
- **Text-cleaning toggles** and a **character cap** for very long selections.

## The text cleaner

Before speaking, the text is cleaned (toggles in Settings → Speech):

- URLs (`https://…`, `www.…`, `example.com/path`) and e-mail addresses
- Markdown: `[text](url)` → `text`, images `![…]()` gone,
  `**bold**`/`__u__`/`~~s~~` stripped, headings & list markers dropped
- Inline and fenced code blocks
- Citation / reference markers (`[1]`, `[12, p. 3]`, `[citation needed]`)
- HTML tags
- Bracket characters `()[]{}` — by default the inner text is kept; *Strip
  bracket content* deletes the content too
- Extra whitespace and space-before-punctuation

## Window settings

<img src="../screenshots/settings-window.png" height="480" alt="Window settings" />

Theme and window behavior — start hidden, close to tray.

## Backup (Settings → Backup)

Export shortcuts, settings, and the voice list to a JSON file, or restore from
one — restore re-downloads any missing voices first.
macOS system voices are not part of the downloadable voice list; a binding
that uses one is restored only when that voice is installed on the target
Mac.

## History

<img src="../screenshots/history.png" height="480" alt="History screen" />

Recent readings with replay, per-item delete, and a retention limit that caps
how many entries are kept.

An entry keeps the text as it was copied, before the
[text cleaner](#the-text-cleaner) and the character cap run, so the History
shows the original. **Replay** sends that original through the same cleaning
and cap again, with the settings current at that moment and the voice now
bound to the entry's language, and it does not add a second entry.

## Test & Now Playing

The **Test** screen lets you audition voices before binding them. While
reading, a **Now Playing** bar shows what is being spoken and offers a Stop
button (the tray icon also reflects the reading state).

## Platform behavior

| | macOS | Linux | Windows |
|---|---|---|---|
| Installers | universal dmg | AppImage, deb | NSIS setup exe |
| Reading the selection | ✅ (simulates ⌘C; apps that copy by themselves, e.g. Tmux Companion, are read from the clipboard) | ⚠️ reads the clipboard as-is | ⚠️ reads the clipboard as-is |
| Piper engine (Python) | ✅ | ✅ | best effort (needs `python` on PATH) |
| Kokoro engine (JavaScript) | ✅ | ✅ | ✅ |
| macOS system voices (Speak Selection) | ✅ | n/a | n/a |
