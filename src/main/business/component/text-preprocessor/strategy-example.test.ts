// Supplements: no text-preprocessing-strategy-catalog.contract.yaml exists for the catalog on purpose.
// Covers: the example of every strategy in the catalog, the one the info bubble in Settings shows. Each "before" is
// run through its step alone and must come out as the "after" the catalog states, so the bubble cannot go stale when a
// regex changes. This is a Vitest fallback because contract yaml cannot express a check that reads the examples from
// another module and cannot load the catalog outside Vite's pipeline, as text-preprocessing-strategy-catalog.test.ts
// explains.
import { describe, expect, it } from 'vitest'

import { TextPreprocessorService } from '#src/main/business/component/text-preprocessor/service'
import {
  type TextPreprocessingStrategyDefinition,
  textPreprocessingStrategyCatalog,
} from '#src/shared/text-preprocessing/text-preprocessing-strategy-catalog'
import { type TextPreprocessing, BracketType, TextPreprocessingStrategy } from '#src/shared/types'

const EXAMPLE_SETTINGS = {
  droppedBracketTypes: [BracketType.ROUND, BracketType.SQUARE, BracketType.CURLY],
  longPathSegmentKeepCount: 2,
  maxChars: 20,
  shouldKeepImageAltText: true,
  strippedBracketTypes: [BracketType.ROUND, BracketType.SQUARE, BracketType.CURLY],
}

const service = new TextPreprocessorService()

const createPreprocessingWithOnly = (id: TextPreprocessingStrategy): TextPreprocessing => {
  const isEnabledByStrategy = Object.fromEntries(
    textPreprocessingStrategyCatalog.list().map((definition) => {
      return [definition.id, definition.id === id]
    }),
  ) as Record<TextPreprocessingStrategy, boolean>

  return { isEnabled: true, isEnabledByStrategy, ...EXAMPLE_SETTINGS }
}

const runStepAlone = (definition: TextPreprocessingStrategyDefinition, text: string): string => {
  const preprocessing = createPreprocessingWithOnly(definition.id)
  if (definition.isLanguageDependent) {
    return service.processAfterLanguageDetection({ langCode: 'sr', preprocessing, text })
  }

  return service.processBeforeLanguageDetection({ preprocessing, text })
}

describe('textPreprocessingStrategyCatalog.list example', () => {
  it.each(textPreprocessingStrategyCatalog.list().map((definition) => [definition.label, definition] as const))(
    'is what the step alone produces for %s',
    (_label, definition) => {
      expect(runStepAlone(definition, definition.example.before)).toBe(definition.example.after)
    },
  )
})
