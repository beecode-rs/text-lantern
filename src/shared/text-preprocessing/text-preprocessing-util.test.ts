// Supplements: no text-preprocessing-util.contract.yaml exists for this module on purpose.
// Covers: `withDefaults` (zero, one, many and oops inputs) and `fromLegacy` (one case per row of the migration
// table). This is a Vitest fallback because contract yaml cannot load this subject: the module uses the enum from
// `#src/shared/types` at runtime, which the contract runner cannot resolve outside Vite's pipeline.
import { describe, expect, it } from 'vitest'

import { textPreprocessingUtil } from '#src/shared/text-preprocessing/text-preprocessing-util'
import { type TextPreprocessing, TextPreprocessingStrategy } from '#src/shared/types'

const DEFAULTS: TextPreprocessing = {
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
    STRIP_URLS: true,
    TERMINATE_LINES: true,
    TIDY_WHITESPACE: true,
    UNWRAP_LINKS: true,
  },
  longPathSegmentKeepCount: 2,
  maxChars: 6000,
}

const CLEANING_IDS = [
  TextPreprocessingStrategy.STRIP_TAGS,
  TextPreprocessingStrategy.STRIP_CODE_BLOCKS,
  TextPreprocessingStrategy.STRIP_INLINE_CODE,
  TextPreprocessingStrategy.STRIP_IMAGES,
  TextPreprocessingStrategy.UNWRAP_LINKS,
  TextPreprocessingStrategy.STRIP_EMAILS,
  TextPreprocessingStrategy.STRIP_URLS,
  TextPreprocessingStrategy.STRIP_CITATIONS,
  TextPreprocessingStrategy.TERMINATE_LINES,
  TextPreprocessingStrategy.STRIP_LIST_MARKERS,
  TextPreprocessingStrategy.STRIP_DECORATIONS,
  TextPreprocessingStrategy.TIDY_WHITESPACE,
]

const NEW_IDS = [
  TextPreprocessingStrategy.SPEAK_TAGS,
  TextPreprocessingStrategy.SHORTEN_LONG_PATHS,
  TextPreprocessingStrategy.SPLIT_CAMEL_CASE,
  TextPreprocessingStrategy.FORMAT_NUMBERS,
]

describe('textPreprocessingUtil.withDefaults', () => {
  it('returns the defaults for an empty object', () => {
    expect(textPreprocessingUtil.withDefaults({ defaults: DEFAULTS, raw: {} })).toEqual(DEFAULTS)
  })

  it('keeps a single overridden key and fills the rest', () => {
    const result = textPreprocessingUtil.withDefaults({
      defaults: DEFAULTS,
      raw: { isEnabledByStrategy: { SPEAK_TAGS: true } },
    })

    expect(result.isEnabledByStrategy.SPEAK_TAGS).toBe(true)
    expect(result.isEnabledByStrategy.STRIP_URLS).toBe(true)
    expect(result.maxChars).toBe(6000)
  })

  it('keeps a full valid object', () => {
    const raw: TextPreprocessing = {
      isEnabled: false,
      isEnabledByStrategy: { ...DEFAULTS.isEnabledByStrategy, FORMAT_NUMBERS: true, STRIP_URLS: false },
      longPathSegmentKeepCount: 4,
      maxChars: 100,
    }

    expect(textPreprocessingUtil.withDefaults({ defaults: DEFAULTS, raw })).toEqual(raw)
  })

  it('falls back to the defaults for wrong types and drops unknown strategy keys', () => {
    const result = textPreprocessingUtil.withDefaults({
      defaults: DEFAULTS,
      raw: {
        isEnabled: 'yes',
        isEnabledByStrategy: { SPEAK_TAGS: 'on', UNKNOWN_STRATEGY: true },
        longPathSegmentKeepCount: 'two',
        maxChars: null,
      },
    })

    expect(result).toEqual(DEFAULTS)
    expect(Object.keys(result.isEnabledByStrategy)).not.toContain('UNKNOWN_STRATEGY')
  })

  it('returns the defaults for a non-object', () => {
    expect(textPreprocessingUtil.withDefaults({ defaults: DEFAULTS, raw: 'oops' })).toEqual(DEFAULTS)
  })

  it('floors maxChars at 0 and the path keep count at 1', () => {
    const result = textPreprocessingUtil.withDefaults({
      defaults: DEFAULTS,
      raw: { longPathSegmentKeepCount: 0, maxChars: -5 },
    })

    expect(result.maxChars).toBe(0)
    expect(result.longPathSegmentKeepCount).toBe(1)
  })
})

describe('textPreprocessingUtil.fromLegacy', () => {
  it('turns every cleaning step on and the new steps off when clean text is on', () => {
    const result = textPreprocessingUtil.fromLegacy({
      defaults: DEFAULTS,
      legacy: { cleanText: true, maxChars: 6000, stripBrackets: false },
    })

    expect(result.isEnabled).toBe(true)
    CLEANING_IDS.forEach((id) => {
      expect(result.isEnabledByStrategy[id]).toBe(true)
    })
    NEW_IDS.forEach((id) => {
      expect(result.isEnabledByStrategy[id]).toBe(false)
    })
    expect(result.longPathSegmentKeepCount).toBe(2)
  })

  it('turns every cleaning step off when clean text is off', () => {
    const result = textPreprocessingUtil.fromLegacy({
      defaults: DEFAULTS,
      legacy: { cleanText: false, maxChars: 6000, stripBrackets: false },
    })

    CLEANING_IDS.forEach((id) => {
      expect(result.isEnabledByStrategy[id]).toBe(false)
    })
    expect(result.isEnabledByStrategy.CAP_CHARACTERS).toBe(true)
  })

  it('enables bracket content removal when clean and strip are on', () => {
    const result = textPreprocessingUtil.fromLegacy({
      defaults: DEFAULTS,
      legacy: { cleanText: true, maxChars: 0, stripBrackets: true },
    })

    expect(result.isEnabledByStrategy.STRIP_BRACKET_CONTENT).toBe(true)
    expect(result.isEnabledByStrategy.DROP_BRACKET_CHARACTERS).toBe(false)
    expect(result.isEnabledByStrategy.CAP_CHARACTERS).toBe(false)
    expect(result.maxChars).toBe(0)
  })

  it('enables bracket character removal when clean is on and strip is off', () => {
    const result = textPreprocessingUtil.fromLegacy({
      defaults: DEFAULTS,
      legacy: { cleanText: true, maxChars: 6000, stripBrackets: false },
    })

    expect(result.isEnabledByStrategy.DROP_BRACKET_CHARACTERS).toBe(true)
    expect(result.isEnabledByStrategy.STRIP_BRACKET_CONTENT).toBe(false)
  })

  it('keeps both bracket steps off when clean is off and strip is on', () => {
    const result = textPreprocessingUtil.fromLegacy({
      defaults: DEFAULTS,
      legacy: { cleanText: false, maxChars: 6000, stripBrackets: true },
    })

    expect(result.isEnabledByStrategy.STRIP_BRACKET_CONTENT).toBe(false)
    expect(result.isEnabledByStrategy.DROP_BRACKET_CHARACTERS).toBe(false)
  })

  it('turns the cap on and keeps the value when maxChars is above 0', () => {
    const result = textPreprocessingUtil.fromLegacy({
      defaults: DEFAULTS,
      legacy: { cleanText: true, maxChars: 1000, stripBrackets: false },
    })

    expect(result.isEnabledByStrategy.CAP_CHARACTERS).toBe(true)
    expect(result.maxChars).toBe(1000)
  })

  it('turns the cap off when maxChars is 0', () => {
    const result = textPreprocessingUtil.fromLegacy({
      defaults: DEFAULTS,
      legacy: { cleanText: true, maxChars: 0, stripBrackets: false },
    })

    expect(result.isEnabledByStrategy.CAP_CHARACTERS).toBe(false)
  })

  it('uses the defaults for missing legacy fields', () => {
    const result = textPreprocessingUtil.fromLegacy({ defaults: DEFAULTS, legacy: {} })

    expect(result.isEnabledByStrategy.STRIP_URLS).toBe(true)
    expect(result.isEnabledByStrategy.DROP_BRACKET_CHARACTERS).toBe(true)
    expect(result.maxChars).toBe(6000)
  })
})
