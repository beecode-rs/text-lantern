// Supplements: no voice-lang.contract.yaml exists for this module on purpose.
// Covers: resolving the language of a voice id, which for macOS voices comes from the discovered voice list
// instead of the voice name, and the "supported macOS voice languages" restriction: which voices it hides, how the
// stored restriction (unset, a list, or an empty list) maps onto checked languages, and how checking or unchecking
// one language changes it. This is a Vitest fallback because contract yaml cannot load this subject: the module
// imports `voiceIdParser` and `voiceLabelUtil` (and through them the `TtsProvider` enum from `#src/shared/types`),
// which the contract runner cannot resolve outside Vite's pipeline.
import { describe, expect, it } from 'vitest'

import { voiceLangUtil } from '#src/renderer/src/lib/voice-lang'
import { type Voice, TtsProvider } from '#src/shared/types'

const voice = (params: { lang: string; name: string; provider: TtsProvider }): Voice => {
  return { hasJson: true, isInUse: false, sizeBytes: 0, ...params }
}

const voices: Voice[] = [
  voice({ lang: 'en', name: 'Samantha', provider: TtsProvider.MACOS }),
  voice({ lang: 'en', name: 'Eddy (English (US))', provider: TtsProvider.MACOS }),
  voice({ lang: 'fr', name: 'Amélie', provider: TtsProvider.MACOS }),
  voice({ lang: 'en', name: 'af_heart', provider: TtsProvider.KOKORO }),
  voice({ lang: 'sr', name: 'sr_Marko_medium', provider: TtsProvider.PIPER }),
]

describe('voiceLangUtil.resolveLangCode', () => {
  it('takes the language of a listed macOS voice, which its name alone does not reveal', () => {
    expect(voiceLangUtil.resolveLangCode({ id: 'MACOS/Samantha', voices })).toBe('en')

    expect(voiceLangUtil.resolveLangCode({ id: 'MACOS/Eddy (English (US))', voices })).toBe('en')

    expect(voiceLangUtil.resolveLangCode({ id: 'MACOS/Amélie', voices })).toBe('fr')
  })

  it('keeps the language of a listed Piper or Kokoro voice', () => {
    expect(voiceLangUtil.resolveLangCode({ id: 'KOKORO/af_heart', voices })).toBe('en')

    expect(voiceLangUtil.resolveLangCode({ id: 'PIPER/sr_Marko_medium', voices })).toBe('sr')
  })

  it('falls back to the name-derived language when the voice is not listed', () => {
    expect(voiceLangUtil.resolveLangCode({ id: 'PIPER/en_GB-alan-medium', voices })).toBe('en')

    expect(voiceLangUtil.resolveLangCode({ id: 'KOKORO/bm_george', voices })).toBe('en')

    expect(voiceLangUtil.resolveLangCode({ id: 'MACOS/Samantha', voices: [] })).not.toBe('en')
  })
})

describe('voiceLangUtil.isVoiceOffered', () => {
  it('offers every voice while the restriction is unset', () => {
    expect(voiceLangUtil.isVoiceOffered({ macOsVoiceLanguages: undefined, voice: voices[0] as Voice })).toBe(true)

    expect(voiceLangUtil.isVoiceOffered({ macOsVoiceLanguages: undefined, voice: voices[4] as Voice })).toBe(true)
  })

  it('offers no macOS voice at all for an empty list', () => {
    expect(voiceLangUtil.isVoiceOffered({ macOsVoiceLanguages: [], voice: voices[0] as Voice })).toBe(false)

    expect(voiceLangUtil.isVoiceOffered({ macOsVoiceLanguages: [], voice: voices[2] as Voice })).toBe(false)
  })

  it('offers macOS voices only for the listed languages', () => {
    expect(voiceLangUtil.isVoiceOffered({ macOsVoiceLanguages: ['fr'], voice: voices[2] as Voice })).toBe(true)

    expect(voiceLangUtil.isVoiceOffered({ macOsVoiceLanguages: ['fr'], voice: voices[0] as Voice })).toBe(false)
  })

  it('never hides a Piper or Kokoro voice, whatever the restriction', () => {
    expect(voiceLangUtil.isVoiceOffered({ macOsVoiceLanguages: [], voice: voices[3] as Voice })).toBe(true)

    expect(voiceLangUtil.isVoiceOffered({ macOsVoiceLanguages: [], voice: voices[4] as Voice })).toBe(true)
  })
})

describe('voiceLangUtil.resolveSelectedMacOsVoiceLanguages', () => {
  it('treats an unset restriction as every available language', () => {
    expect(
      voiceLangUtil.resolveSelectedMacOsVoiceLanguages({
        availableCodes: ['de', 'en', 'fr'],
        macOsVoiceLanguages: undefined,
      }),
    ).toEqual(['de', 'en', 'fr'])
  })

  it('treats an empty list as no language at all', () => {
    expect(
      voiceLangUtil.resolveSelectedMacOsVoiceLanguages({ availableCodes: ['de', 'en', 'fr'], macOsVoiceLanguages: [] }),
    ).toEqual([])
  })

  it('keeps the listed languages that still have voices and drops the rest', () => {
    expect(
      voiceLangUtil.resolveSelectedMacOsVoiceLanguages({
        availableCodes: ['de', 'en'],
        macOsVoiceLanguages: ['fr', 'en'],
      }),
    ).toEqual(['en'])
  })
})

describe('voiceLangUtil.toggleMacOsVoiceLanguage', () => {
  const availableCodes = ['de', 'en', 'fr']

  it('unchecking a language while all are selected stores every other language', () => {
    expect(
      voiceLangUtil.toggleMacOsVoiceLanguage({ availableCodes, code: 'fr', macOsVoiceLanguages: undefined }),
    ).toEqual(['de', 'en'])
  })

  it('checking the last unchecked language unsets the restriction again', () => {
    expect(
      voiceLangUtil.toggleMacOsVoiceLanguage({ availableCodes, code: 'fr', macOsVoiceLanguages: ['de', 'en'] }),
    ).toBeUndefined()
  })

  it('adds a checked language to the stored list', () => {
    expect(voiceLangUtil.toggleMacOsVoiceLanguage({ availableCodes, code: 'en', macOsVoiceLanguages: ['de'] })).toEqual(
      ['de', 'en'],
    )
  })

  it('removes an unchecked language from the stored list', () => {
    expect(
      voiceLangUtil.toggleMacOsVoiceLanguage({ availableCodes, code: 'de', macOsVoiceLanguages: ['de', 'en'] }),
    ).toEqual(['en'])
  })

  it('lets the last selected language be unchecked, which leaves an empty list', () => {
    expect(voiceLangUtil.toggleMacOsVoiceLanguage({ availableCodes, code: 'de', macOsVoiceLanguages: ['de'] })).toEqual(
      [],
    )
  })

  it('checks a language again once none was selected', () => {
    expect(voiceLangUtil.toggleMacOsVoiceLanguage({ availableCodes, code: 'en', macOsVoiceLanguages: [] })).toEqual([
      'en',
    ])
  })

  it('ignores a language that has no voices, and drops stale codes on the way', () => {
    expect(
      voiceLangUtil.toggleMacOsVoiceLanguage({ availableCodes, code: 'sr', macOsVoiceLanguages: ['en', 'sr'] }),
    ).toEqual(['en'])

    expect(
      voiceLangUtil.toggleMacOsVoiceLanguage({
        availableCodes,
        code: 'sr',
        macOsVoiceLanguages: ['de', 'en', 'fr', 'sr'],
      }),
    ).toBeUndefined()
  })
})
