// Supplements: no lang-util.contract.yaml exists for this module on purpose.
// Covers: how a reading picks its language binding, in particular the fallback to a binding of an interchangeable
// language (Serbian, Croatian, Bosnian and Montenegrin) when the detected or requested language has no binding of
// its own, while an exact binding always wins and unrelated languages are never substituted; that the detector is
// handed at most the first 20000 characters of the text, since the character cap is optional now; and how the voice
// of the next reading is predicted before its text exists. This is a Vitest
// fallback because contract yaml cannot load this subject: the module imports
// `#src/shared/language/language-catalog`, which the contract runner cannot resolve outside Vite's pipeline.
// Language detection runs for real (tinyld), so the fixtures are full sentences; the detector is wrapped in a
// pass-through spy so that a test can see how much of the text it was handed.
import { detect } from 'tinyld'
import { describe, expect, it, vi } from 'vitest'

import { langUtil } from '#src/main/util/lang-util'
import { BracketType, type LanguageBinding, type Settings } from '#src/shared/types'

vi.mock('tinyld', async (importOriginal) => {
  const actual = await importOriginal<typeof import('tinyld')>()

  return { ...actual, detect: vi.fn(actual.detect) }
})

const SERBIAN_CYRILLIC =
  'Данас је леп дан и сунце сија над Београдом. Волим да читам књиге уз кафу ујутру и вечери, када је тихо.'
const ENGLISH =
  'Today is a fine day and the sun is shining over the city. I like to read books in the quiet of the morning.'

const binding = (langCode: string): LanguageBinding => {
  return {
    id: langCode,
    langCode,
    rateOverride: 1,
    shouldOverrideRate: false,
    shortcut: '',
    voice: `PIPER/${langCode}_voice`,
  }
}

const settingsWith = (params: { bindings: LanguageBinding[]; fallbackLang?: string } = { bindings: [] }): Settings => {
  return {
    autoShortcut: '',
    fallbackLang: params.fallbackLang ?? '',
    historyLimit: 5,
    languageBindings: params.bindings,
    loadingBleepDelayMs: 1000,
    rate: 1,
    schemaVersion: 5,
    shouldBleepWhileLoadingModel: true,
    shouldCloseToTray: false,
    shouldStartHidden: true,
    stopShortcut: '',
    textPreprocessing: {
      droppedBracketTypes: [BracketType.ROUND, BracketType.SQUARE, BracketType.CURLY],
      isEnabled: true,
      isEnabledByStrategy: {
        CAP_CHARACTERS: true,
        DROP_BRACKET_CHARACTERS: true,
        FORMAT_NUMBERS: false,
        SHORTEN_LONG_PATHS: false,
        SPEAK_TAGS: false,
        SPLIT_CAMEL_CASE: false,
        STRIP_BRACKET_CONTENT: false,
        STRIP_CITATIONS: true,
        STRIP_CODE_BLOCKS: true,
        STRIP_DECORATIONS: true,
        STRIP_EMAILS: true,
        STRIP_IMAGES: true,
        STRIP_INLINE_CODE: true,
        STRIP_LIST_MARKERS: true,
        STRIP_TAGS: true,
        STRIP_URL_PREFIXES: true,
        TERMINATE_LINES: true,
        TIDY_WHITESPACE: true,
        UNWRAP_LINKS: true,
      },
      longPathSegmentKeepCount: 2,
      maxChars: 6000,
      shouldKeepImageAltText: true,
      strippedBracketTypes: [BracketType.ROUND, BracketType.SQUARE, BracketType.CURLY],
    },
    theme: 'system',
    voiceIdleUnloadMinutes: 10,
  }
}

const resolveVoiceId = (params: { lang: string; settings: Settings; text: string }): string | undefined => {
  return langUtil.resolveVoice({ lang: params.lang, settings: params.settings, text: params.text })?.id
}

const predictVoiceId = (params: { hintLangCode?: string; lang: string; settings: Settings }): string | undefined => {
  return langUtil.predictVoice({
    hintLangCode: params.hintLangCode ?? '',
    lang: params.lang,
    settings: params.settings,
  })?.id
}

describe('langUtil.detectLang', () => {
  it('detects Serbian and English on the fixtures', () => {
    expect(langUtil.detectLang({ text: SERBIAN_CYRILLIC })).toBe('sr')

    expect(langUtil.detectLang({ text: ENGLISH })).toBe('en')
  })

  it('hands the detector at most the first 20000 characters', () => {
    const longText = `${ENGLISH} `.repeat(200)

    expect(langUtil.detectLang({ text: longText })).toBe('en')
    expect(vi.mocked(detect)).toHaveBeenLastCalledWith(longText.slice(0, 20000))
  })

  it('hands the detector a short text whole', () => {
    expect(langUtil.detectLang({ text: ENGLISH })).toBe('en')
    expect(vi.mocked(detect)).toHaveBeenLastCalledWith(ENGLISH)
  })
})

describe('langUtil.resolveVoice', () => {
  it('returns the binding of the requested language', () => {
    expect(
      resolveVoiceId({ lang: 'hr', settings: settingsWith({ bindings: [binding('en'), binding('hr')] }), text: '' }),
    ).toBe('hr')
  })

  it('uses an interchangeable binding when auto-detect finds a language that has no binding', () => {
    const settings = settingsWith({ bindings: [binding('en'), binding('hr')], fallbackLang: 'en' })

    expect(resolveVoiceId({ lang: 'auto', settings, text: SERBIAN_CYRILLIC })).toBe('hr')
  })

  it('prefers the exact binding over an interchangeable one', () => {
    const settings = settingsWith({ bindings: [binding('hr'), binding('sr')] })

    expect(resolveVoiceId({ lang: 'auto', settings, text: SERBIAN_CYRILLIC })).toBe('sr')

    expect(resolveVoiceId({ lang: 'hr', settings, text: '' })).toBe('hr')
  })

  it('uses an interchangeable binding for a requested language without one, as History replay does', () => {
    const settings = settingsWith({ bindings: [binding('en'), binding('sr')] })

    expect(resolveVoiceId({ lang: 'hr', settings, text: '' })).toBe('sr')

    expect(resolveVoiceId({ lang: 'bs', settings, text: '' })).toBe('sr')

    expect(resolveVoiceId({ lang: 'me', settings, text: '' })).toBe('sr')
  })

  it('never substitutes a language outside the group', () => {
    const settings = settingsWith({ bindings: [binding('en'), binding('sl')], fallbackLang: 'en' })

    expect(resolveVoiceId({ lang: 'auto', settings, text: SERBIAN_CYRILLIC })).toBe('en')

    expect(resolveVoiceId({ lang: 'sr', settings, text: '' })).toBe('en')
  })

  it('still falls back to the fallback language when nothing is interchangeable', () => {
    const settings = settingsWith({ bindings: [binding('en'), binding('de')], fallbackLang: 'de' })

    expect(resolveVoiceId({ lang: 'auto', settings, text: SERBIAN_CYRILLIC })).toBe('de')
  })
})

describe('langUtil.predictVoice', () => {
  it('predicts the binding of the requested language without looking at any text', () => {
    const settings = settingsWith({ bindings: [binding('en'), binding('hr')] })

    expect(predictVoiceId({ lang: 'hr', settings })).toBe('hr')
    expect(predictVoiceId({ lang: 'de', settings })).toBe('en')
  })

  it('predicts the binding that auto-detect settled on last time', () => {
    const settings = settingsWith({ bindings: [binding('sr'), binding('en')], fallbackLang: 'sr' })

    expect(predictVoiceId({ hintLangCode: 'en', lang: 'auto', settings })).toBe('en')
  })

  it('falls back to the usual auto-detect choice when nothing was detected yet or the hinted binding is gone', () => {
    const settings = settingsWith({ bindings: [binding('en'), binding('de')], fallbackLang: 'de' })

    expect(predictVoiceId({ lang: 'auto', settings })).toBe('de')
    expect(predictVoiceId({ hintLangCode: 'sr', lang: 'auto', settings })).toBe('de')
    expect(
      predictVoiceId({ hintLangCode: 'en', lang: 'auto', settings: settingsWith({ bindings: [] }) }),
    ).toBeUndefined()
  })
})
