// Supplements: no lang-util.contract.yaml exists for this module on purpose.
// Covers: how a reading picks its language binding, in particular the fallback to a binding of an interchangeable
// language (Serbian, Croatian, Bosnian and Montenegrin) when the detected or requested language has no binding of
// its own, while an exact binding always wins and unrelated languages are never substituted. This is a Vitest
// fallback because contract yaml cannot load this subject: the module imports
// `#src/shared/language/language-catalog`, which the contract runner cannot resolve outside Vite's pipeline.
// Language detection runs for real (tinyld), so the fixtures are full sentences.
import { describe, expect, it } from 'vitest'

import { langUtil } from '#src/main/util/lang-util'
import { type LanguageBinding, type Settings } from '#src/shared/types'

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
    maxChars: 6000,
    playbackStartDelayMs: 500,
    rate: 1,
    schemaVersion: 4,
    shouldBleepWhileLoadingModel: true,
    shouldCleanText: true,
    shouldCloseToTray: false,
    shouldStartHidden: true,
    shouldStripBrackets: false,
    stopShortcut: '',
    theme: 'system',
  }
}

const resolveVoiceId = (params: { lang: string; settings: Settings; text: string }): string | undefined => {
  return langUtil.resolveVoice({ lang: params.lang, settings: params.settings, text: params.text })?.id
}

describe('langUtil.detectLang', () => {
  it('detects Serbian and English on the fixtures', () => {
    expect(langUtil.detectLang({ text: SERBIAN_CYRILLIC })).toBe('sr')

    expect(langUtil.detectLang({ text: ENGLISH })).toBe('en')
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
