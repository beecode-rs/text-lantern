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

The text goes through the same pipeline first: the selection is grabbed,
[preprocessing](#preprocessing) runs, and the character cap is applied.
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
To run the text through [preprocessing](#preprocessing), use a Text Lantern
shortcut instead.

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

When the app being copied from puts rich text (HTML) on the clipboard, as
browsers do, the text is taken from its structure rather than from the plain
text. A heading, a paragraph and a table row each become a block of their own,
a list item becomes a line led by a bullet or its number, and scripts, styles
and hidden elements are left out. The rich text is used only while it carries
at least half of what the plain text carries; otherwise the plain text is read
as before. Either way the result goes through
[preprocessing](#preprocessing) like any other selection.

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

The text-cleaning steps and the character cap have their own tab: see
[Preprocessing](#preprocessing).

## Preprocessing

Before speaking, the selected text is prepared in up to 19 ordered steps,
each with a switch of its own. The **Preprocessing** tab of **Settings**
(**Settings → Preprocessing**, right after **Speech**) lists them in the order
they run:

1. **Speak tags**: reads a tag such as `<some-tag>` as "tag some-tag" and
   drops its attributes
2. **Remove code blocks**: removes fenced code blocks
3. **Remove inline code**: removes `inline code`
4. **Remove images**: removes Markdown images
5. **Keep link text**: `[text](url)` becomes `text`
6. **Remove tags**: removes HTML and XML tags
7. **Remove e-mail addresses**
8. **Remove URLs**: `https://…`, `www.…` and bare domains such as
   `example.com/path`
9. **Remove citations**: `[1]`, `[12, p. 3]`, `[citation needed]`
10. **End lines with a period**: ends a heading, paragraph or list item that
    has no closing punctuation with a period, so the voice pauses before the
    next line
11. **Remove list markers**: bullets, numbering, headings and quote markers
12. **Remove bracketed content**: deletes the text inside the brackets you
    pick out of `() [] {} <>` entirely
13. **Remove bracket characters**: removes the brackets you pick out of
    `() [] {} <>` but keeps the text inside
14. **Remove Markdown decorations**: `* _ ~ | > #` become a space
15. **Shorten long paths**: `/this/is/a/long/folder/path` becomes
    `.../folder/path`; **Parts to keep** sets how many
16. **Split camelCase**: `someStrangeText` becomes `some Strange Text`
17. **Tidy whitespace**: collapses spaces, fixes space-before-punctuation and
    tidies blank lines
18. **Character cap**: cuts the text to a maximum number of characters and
    marks the cut with ` …`; **Max characters** `0` means unlimited
19. **Format numbers**: writes numbers the way the reading voice expects, for
    example `15.000` as `15000`

By default **Remove bracketed content** and the four newer steps (**Speak
tags**, **Shorten long paths**, **Split camelCase**, **Format numbers**) are
off; every other step is on, with a cap of 6000 characters.

**Picking the brackets.** Each of the two bracket steps has four buttons, `( )`,
`[ ]`, `{ }` and `< >`, for the bracket types it handles. Round, square and
curly are on by default, which is what the steps handled before. `< >` also
catches a comparison such as `a < b > c`, and a step with no bracket type
picked does nothing.

**Master switch.** **Preprocess text before reading** turns every step off at
once. Off, the selection is read exactly as copied; the switches underneath
are kept, and the steps are disabled until it is on again.

**The order matters.** Each step sees what the previous one left behind.
**Speak tags** runs before **Remove tags** (with both on, every named tag is
announced), **End lines with a period** runs before **Remove list markers** so
that it can still see the bullets, the two rewrites (**Shorten long paths**,
**Split camelCase**) come once everything removable is gone, and **Format
numbers** runs last, because it needs the voice.

**Why lines end with a period.** A voice pauses at sentence punctuation, and
a heading or list item copied from a web page usually has none. Without it the
macOS voices treat a line break as a plain space, so a heading, the paragraph
under it and the list below read as one sentence; Piper separates the lines
but gives only a short gap and no falling tone at the end (Kokoro pauses at a
line break by itself). **End lines with a period** closes each line that ends
a unit: the next line is blank, starts with a list marker or a Markdown
heading, or there is no next line. A line in the middle of a wrapped paragraph
is left alone, and so is a line that already ends with `.` `!` `?` `…` `:` `;`
or `,`, or with a symbol such as `=` or `{`, so code stays readable. The
period counts toward the **Character cap**.

**Format numbers follows the voice.** Thousands separators are always
removed: a single separator with one to three digits before it and exactly
three after is one, so `15.000` and `1,000` are read as `15000` and `1000`,
unless the number starts with `0` (`0.500` stays a decimal). The decimal
separator is written the way the voice that reads expects it: `15,000.00`
becomes `15000,00` for a Serbian voice and `15000.00` for an English one,
and `3.14159` becomes `3,14159` in Serbian. A language the step has no rule
for keeps the separator the number came with, and so does a text for which
no voice is found. Anything that is not safely a number is left alone: a
date (`15.03.2024`), a version (`1.2.3`), an address (`192.168.1.1`), a time
(`12:30`), and a number that touches a letter (`A15.000`).

Because the voice decides, the step runs after the voice has been chosen.
With the auto-detect shortcut the language is detected from the text that
remains after the other 18 steps. The language of the binding counts, not
that of the voice: a Croatian voice bound to Serbian formats for Serbian,
and the English shortcut formats for English whatever the text.

**Preview.** Under **Preview** on the same tab, pick a language
(Auto-detect or any language with a binding; its voice does not need to be
downloaded), paste text and press **Test text cleanup**. The result is what
a reading would speak with the switches as they are set right now. It comes
from the same code as a real reading, only without speaking. When a voice
is found, the caption under the result names its language.

**Numbers survive the cleaning.** Three steps used to eat numbers and no
longer do. **Remove URLs** leaves a bare domain alone when its last part
starts with a digit, so `3.14`, `1.5`, `v1.2.3` and `192.168.1.1` stay (a
domain such as `3m.com` is still removed). **Remove list markers** drops a
numbered marker only when a space follows it, so a line that starts with
`3.14 is pi` or `15.000 din` is kept whole, and it also removes the bullet
characters browsers put on the clipboard (`• ◦ ▪ ● ‣ ·`) and a dash that
opens a line. The **character cap** trims the text before it measures.

**Edge cases.**

- A dotted word whose last part starts with a letter, such as `index.ts`,
  `name.txt` or `1.item`, still counts as a bare domain and is removed by
  **Remove URLs**. Turn that step off to keep such words whole.
- When nothing is left after preprocessing (a selection that is only a URL,
  for example), nothing is read.
- An upgrade carries the former **Clean text** switch and **Strip bracket
  content** setting over step by step: the steps the old cleaner ran are on,
  the four new ones are off, and the old character cap is **Character cap**
  with its value. Apart from the three corrections above, a reading sounds
  as before.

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

An entry keeps the text as it was copied, before
[preprocessing](#preprocessing) runs, so the History shows the original.
**Replay** sends that original through the same steps again, with the
settings current at that moment and the voice now bound to the entry's
language, and it does not add a second entry.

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
