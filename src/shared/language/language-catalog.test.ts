// Supplements: no language-catalog.contract.yaml exists for this module on purpose.
// Covers: language groups, the languages whose voices can stand in for each other (Serbian, Croatian, Bosnian and
// Montenegrin), including a group declared on a user-added language, and the agreement between the app's language
// list and the languages macOS ships voices for. This is a Vitest fallback because contract yaml cannot load this
// subject: the module imports `#src/shared/language/languages-raw`, which the contract runner cannot resolve
// outside Vite's pipeline.
import { describe, expect, it } from 'vitest'

import { LanguageCatalog } from '#src/shared/language/language-catalog'

const SERBO_CROATIAN = ['bs', 'hr', 'me', 'sr']

const MAC_OS_VOICE_LANGUAGES = [
  'ar',
  'bg',
  'bn',
  'ca',
  'cs',
  'da',
  'de',
  'el',
  'en',
  'es',
  'fi',
  'fr',
  'he',
  'hi',
  'hr',
  'hu',
  'id',
  'it',
  'ja',
  'kk',
  'kn',
  'ko',
  'lt',
  'ms',
  'no',
  'nl',
  'pl',
  'pt',
  'ro',
  'ru',
  'sk',
  'sl',
  'sv',
  'ta',
  'te',
  'th',
  'tr',
  'uk',
  'vi',
  'zh',
]

describe('LanguageCatalog language list', () => {
  it('lists Croatian, Bosnian, Montenegrin, Catalan, Malay and Slovenian with a display name', () => {
    const catalog = new LanguageCatalog()
    const codes = catalog.list().map((language) => {
      return language.code
    })

    expect(codes).toEqual(expect.arrayContaining(['bs', 'ca', 'hr', 'me', 'ms', 'sl']))

    expect(catalog.getDisplayName({ code: 'hr' })).toBe('Croatian')

    expect(catalog.getDisplayName({ code: 'bs' })).toBe('Bosnian')

    expect(catalog.getDisplayName({ code: 'me' })).toBe('Montenegrin')
  })

  it('has a language for every language macOS ships voices for', () => {
    const catalog = new LanguageCatalog()
    const unnamed = MAC_OS_VOICE_LANGUAGES.filter((code) => {
      return catalog.getDisplayName({ code }) === code
    })

    expect(unnamed).toEqual([])
  })
})

describe('LanguageCatalog.isSameLanguageGroup', () => {
  it('treats every pair of Serbian, Croatian, Bosnian and Montenegrin as the same group', () => {
    const catalog = new LanguageCatalog()

    SERBO_CROATIAN.forEach((first) => {
      SERBO_CROATIAN.forEach((second) => {
        expect(catalog.isSameLanguageGroup({ a: first, b: second })).toBe(true)
      })
    })
  })

  it('does not pull neighbouring or unrelated languages into the group', () => {
    const catalog = new LanguageCatalog()

    SERBO_CROATIAN.forEach((code) => {
      expect(catalog.isSameLanguageGroup({ a: code, b: 'en' })).toBe(false)

      expect(catalog.isSameLanguageGroup({ a: code, b: 'sl' })).toBe(false)

      expect(catalog.isSameLanguageGroup({ a: code, b: 'mk' })).toBe(false)
    })
  })

  it('is false for languages without a group and for unknown codes', () => {
    const catalog = new LanguageCatalog()

    expect(catalog.isSameLanguageGroup({ a: 'en', b: 'de' })).toBe(false)

    expect(catalog.isSameLanguageGroup({ a: 'sr', b: 'xx' })).toBe(false)

    expect(catalog.isSameLanguageGroup({ a: 'xx', b: 'sr' })).toBe(false)
  })

  it('honours a group declared on a user-added language', () => {
    process.env['languages'] = JSON.stringify([{ code: 'sh', group: 'serbo-croatian', name: 'Serbo-Croatian' }])
    try {
      const catalog = new LanguageCatalog()

      expect(catalog.isSameLanguageGroup({ a: 'sh', b: 'sr' })).toBe(true)

      expect(catalog.isSameLanguageGroup({ a: 'sh', b: 'en' })).toBe(false)
    } finally {
      delete process.env['languages']
    }
  })

  it('keeps the built-in group when a user entry only renames a language', () => {
    process.env['languages'] = JSON.stringify([{ code: 'sr', name: 'Serbian (Latin)' }])
    try {
      const catalog = new LanguageCatalog()

      expect(catalog.getDisplayName({ code: 'sr' })).toBe('Serbian (Latin)')

      expect(catalog.isSameLanguageGroup({ a: 'sr', b: 'hr' })).toBe(true)
    } finally {
      delete process.env['languages']
    }
  })
})
