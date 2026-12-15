// Supplements: no utterance-use-case.contract.yaml exists for this module on purpose.
// Covers: utteranceUseCase.prepare, the one preparation that a real reading and the preview share: the strategies that
// do not depend on the language run first, then the voice is resolved (the language is detected on the preprocessed text
// while the shortcut is "auto"), then the strategies that depend on the language of the binding that will read. A text
// that nothing is left of comes back without a voice and without a language, so a reading ends quietly instead of
// reporting a missing language. It also pins the sample text that the Preprocessing preview starts with: under the
// default switches its tags are removed and its numbers and its path are left as written. This is a Vitest fallback
// because contract yaml cannot load this subject: the use case
// imports the text preprocessor service, which uses the enum from `#src/shared/types` at runtime through the strategy
// catalog, and `langUtil`, which imports `#src/shared/language/language-catalog`; the contract runner cannot resolve
// either outside Vite's pipeline. The default switches are read from the real constants, so `electron` is mocked the
// way service.test.ts does it. Language detection runs for real (tinyld), so the fixtures are full sentences.
import { describe, expect, it, vi } from 'vitest'

import { type LanguageBinding, type Settings, TextPreprocessingStrategy } from '#src/shared/types'

vi.mock('electron', () => ({
  app: {
    getAppPath: vi.fn((): string => '/tmp/text-lantern-test'),
    getPath: vi.fn((): string => '/tmp/text-lantern-test'),
    isPackaged: false,
  },
}))

const { utteranceUseCase } = await import('#src/main/business/use-case/utterance-use-case')
const { constant } = await import('#src/main/util/constants')

const ENGLISH =
  'Today is a fine day and the sun is shining over the city. I like to read books in the quiet of the morning.'
const SERBIAN_CYRILLIC =
  'Данас је леп дан и сунце сија над Београдом. Волим да читам књиге уз кафу ујутру и вечери, када је тихо.'
const ENGLISH_NUMBER_SENTENCE = ' It costs 1.5 coins more than yesterday.'
const SERBIAN_NUMBER_SENTENCE = ' Košta 1.5 dinara više nego juče.'
const PREVIEW_SAMPLE =
  '<note>Sold 15.000 items for 15,000.00 at /this/is/a/long/folder/path, see someStrangeValue.</note>'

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

const createSettings = (params: { bindings?: LanguageBinding[] } = {}): Settings => {
  return { ...constant().settings.defaultSettings, languageBindings: params.bindings ?? [] }
}

const withNumberFormatting = (settings: Settings): Settings => {
  const { textPreprocessing } = settings

  return {
    ...settings,
    textPreprocessing: {
      ...textPreprocessing,
      isEnabledByStrategy: {
        ...textPreprocessing.isEnabledByStrategy,
        [TextPreprocessingStrategy.FORMAT_NUMBERS]: true,
      },
    },
  }
}

describe('utteranceUseCase.prepare', () => {
  it('detects the language for auto and keeps the number as English writes it', () => {
    const englishBinding = binding('en')
    const settings = withNumberFormatting(createSettings({ bindings: [binding('sr'), englishBinding] }))
    const text = `${ENGLISH}${ENGLISH_NUMBER_SENTENCE}`

    const prepared = utteranceUseCase.prepare({ lang: 'auto', settings, text })

    expect(prepared.binding).toBe(englishBinding)
    expect(prepared.langCode).toBe('en')
    expect(prepared.text).toBe(text)
  })

  it('formats the number for the requested language, whatever language the text is in', () => {
    const serbianBinding = binding('sr')
    const settings = withNumberFormatting(createSettings({ bindings: [serbianBinding] }))

    const prepared = utteranceUseCase.prepare({ lang: 'sr', settings, text: `${ENGLISH}${ENGLISH_NUMBER_SENTENCE}` })

    expect(prepared.binding).toBe(serbianBinding)
    expect(prepared.langCode).toBe('sr')
    expect(prepared.text).toBe(`${ENGLISH} It costs 1,5 coins more than yesterday.`)
  })

  it('formats for the language of the binding that reads when it stands in for a requested language of the same group', () => {
    const serbianBinding = binding('sr')
    const settings = withNumberFormatting(createSettings({ bindings: [serbianBinding] }))

    const prepared = utteranceUseCase.prepare({
      lang: 'hr',
      settings,
      text: `${SERBIAN_CYRILLIC}${SERBIAN_NUMBER_SENTENCE}`,
    })

    expect(prepared.binding).toBe(serbianBinding)
    expect(prepared.langCode).toBe('sr')
    expect(prepared.text).toBe(`${SERBIAN_CYRILLIC} Košta 1,5 dinara više nego juče.`)
  })

  it('returns no voice, no language and no text when nothing is left of the text', () => {
    const settings = createSettings({ bindings: [binding('en')] })

    const prepared = utteranceUseCase.prepare({ lang: 'en', settings, text: 'https://example.com' })

    expect(prepared).toEqual({ binding: null, langCode: null, text: '' })
  })

  it('returns no binding while no language is set up', () => {
    const prepared = utteranceUseCase.prepare({ lang: 'en', settings: createSettings(), text: ENGLISH })

    expect(prepared).toEqual({ binding: null, langCode: null, text: ENGLISH })
  })

  it('removes the tags of the preview sample and keeps its numbers and its path under the default switches', () => {
    const prepared = utteranceUseCase.prepare({ lang: 'en', settings: createSettings(), text: PREVIEW_SAMPLE })

    expect(prepared.text).toBe('Sold 15.000 items for 15,000.00 at /this/is/a/long/folder/path, see someStrangeValue.')
  })
})
