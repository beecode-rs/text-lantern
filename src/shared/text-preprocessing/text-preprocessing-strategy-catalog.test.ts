// Supplements: no text-preprocessing-strategy-catalog.contract.yaml exists for this module on purpose.
// Covers: the ordered list of the 19 strategies and which of them depend on the reading language. This is a
// Vitest fallback because contract yaml cannot load this subject: the module uses the enum from
// `#src/shared/types` at runtime, which the contract runner cannot resolve outside Vite's pipeline.
import { describe, expect, it } from 'vitest'

import { textPreprocessingStrategyCatalog } from '#src/shared/text-preprocessing/text-preprocessing-strategy-catalog'

describe('textPreprocessingStrategyCatalog.list', () => {
  it('returns the 19 strategy ids in execution order', () => {
    const ids = textPreprocessingStrategyCatalog.list().map((definition) => {
      return definition.id
    })

    expect(ids).toEqual([
      'SPEAK_TAGS',
      'STRIP_CODE_BLOCKS',
      'STRIP_INLINE_CODE',
      'STRIP_IMAGES',
      'UNWRAP_LINKS',
      'STRIP_TAGS',
      'STRIP_EMAILS',
      'STRIP_URL_PREFIXES',
      'STRIP_CITATIONS',
      'TERMINATE_LINES',
      'STRIP_LIST_MARKERS',
      'STRIP_BRACKET_CONTENT',
      'DROP_BRACKET_CHARACTERS',
      'STRIP_DECORATIONS',
      'SHORTEN_LONG_PATHS',
      'SPLIT_CAMEL_CASE',
      'TIDY_WHITESPACE',
      'CAP_CHARACTERS',
      'FORMAT_NUMBERS',
    ])
  })

  it('marks only FORMAT_NUMBERS as language dependent', () => {
    const dependentIds = textPreprocessingStrategyCatalog
      .list()
      .filter((definition) => {
        return definition.isLanguageDependent
      })
      .map((definition) => {
        return definition.id
      })

    expect(dependentIds).toEqual(['FORMAT_NUMBERS'])
  })
})
