import { textPreprocessingStrategyCatalog } from '#src/shared/text-preprocessing/text-preprocessing-strategy-catalog'
import { BracketType, type TextPreprocessing, TextPreprocessingStrategy } from '#src/shared/types'

interface LegacyTextPreprocessing {
  cleanText?: boolean
  maxChars?: number
  stripBrackets?: boolean
}

const CLEANING_STRATEGIES: readonly TextPreprocessingStrategy[] = [
  TextPreprocessingStrategy.STRIP_TAGS,
  TextPreprocessingStrategy.STRIP_CODE_BLOCKS,
  TextPreprocessingStrategy.STRIP_INLINE_CODE,
  TextPreprocessingStrategy.STRIP_IMAGES,
  TextPreprocessingStrategy.UNWRAP_LINKS,
  TextPreprocessingStrategy.STRIP_EMAILS,
  TextPreprocessingStrategy.STRIP_URL_PREFIXES,
  TextPreprocessingStrategy.STRIP_CITATIONS,
  TextPreprocessingStrategy.TERMINATE_LINES,
  TextPreprocessingStrategy.STRIP_LIST_MARKERS,
  TextPreprocessingStrategy.STRIP_DECORATIONS,
  TextPreprocessingStrategy.TIDY_WHITESPACE,
]

// Ids that were renamed: a choice stored under the old name still counts.
const PREVIOUS_STRATEGY_IDS: Partial<Record<TextPreprocessingStrategy, string>> = {
  [TextPreprocessingStrategy.STRIP_URL_PREFIXES]: 'STRIP_URLS',
}

const toRecord = (value: unknown): Record<string, unknown> => {
  if (typeof value === 'object' && value !== null && !Array.isArray(value)) {
    return value as Record<string, unknown>
  }

  return {}
}

const readBoolean = (params: { fallback: boolean; value: unknown }): boolean => {
  if (typeof params.value === 'boolean') {
    return params.value
  }

  return params.fallback
}

const readCount = (params: { fallback: number; minimum: number; value: unknown }): number => {
  const { fallback, minimum, value } = params
  if (typeof value === 'number' && Number.isFinite(value)) {
    return Math.max(minimum, Math.floor(value))
  }

  return Math.max(minimum, Math.floor(fallback))
}

const readBracketTypes = (params: { fallback: readonly BracketType[]; value: unknown }): BracketType[] => {
  if (!Array.isArray(params.value)) {
    return [...params.fallback]
  }
  const stored = new Set<unknown>(params.value)
  const bracketTypes = Object.values(BracketType).filter((bracketType) => {
    return stored.has(bracketType)
  })
  if (bracketTypes.length === 0 && stored.size > 0) {
    return [...params.fallback]
  }

  return bracketTypes
}

const isLegacyStrategyOn = (params: {
  id: TextPreprocessingStrategy
  isCleanOn: boolean
  isStripOn: boolean
  maxChars: number
}): boolean => {
  const { id, isCleanOn, isStripOn, maxChars } = params
  switch (id) {
    case TextPreprocessingStrategy.STRIP_BRACKET_CONTENT: {
      return isCleanOn && isStripOn
    }
    case TextPreprocessingStrategy.DROP_BRACKET_CHARACTERS: {
      return isCleanOn && !isStripOn
    }
    case TextPreprocessingStrategy.CAP_CHARACTERS: {
      return maxChars > 0
    }
    default: {
      return isCleanOn && CLEANING_STRATEGIES.includes(id)
    }
  }
}

export const textPreprocessingUtil = {
  fromLegacy(params: { defaults: TextPreprocessing; legacy: LegacyTextPreprocessing }): TextPreprocessing {
    const { defaults, legacy } = params
    const isCleanOn = readBoolean({ fallback: true, value: legacy.cleanText })
    const isStripOn = readBoolean({ fallback: false, value: legacy.stripBrackets })
    const maxChars = readCount({ fallback: defaults.maxChars, minimum: 0, value: legacy.maxChars })
    const isEnabledByStrategy = Object.fromEntries(
      textPreprocessingStrategyCatalog.list().map((definition) => {
        return [definition.id, isLegacyStrategyOn({ id: definition.id, isCleanOn, isStripOn, maxChars })]
      }),
    ) as Record<TextPreprocessingStrategy, boolean>

    return {
      droppedBracketTypes: [...defaults.droppedBracketTypes],
      isEnabled: true,
      isEnabledByStrategy,
      longPathSegmentKeepCount: defaults.longPathSegmentKeepCount,
      maxChars,
      shouldKeepImageAltText: defaults.shouldKeepImageAltText,
      strippedBracketTypes: [...defaults.strippedBracketTypes],
    }
  },

  withDefaults(params: { defaults: TextPreprocessing; raw: unknown }): TextPreprocessing {
    const { defaults } = params
    const raw = toRecord(params.raw)
    const rawByStrategy = toRecord(raw.isEnabledByStrategy)
    const isEnabledByStrategy = Object.fromEntries(
      textPreprocessingStrategyCatalog.list().map((definition) => {
        const fallback = defaults.isEnabledByStrategy[definition.id]

        const previousId = PREVIOUS_STRATEGY_IDS[definition.id] ?? definition.id

        return [
          definition.id,
          readBoolean({ fallback, value: rawByStrategy[definition.id] ?? rawByStrategy[previousId] }),
        ]
      }),
    ) as Record<TextPreprocessingStrategy, boolean>

    return {
      droppedBracketTypes: readBracketTypes({
        fallback: defaults.droppedBracketTypes,
        value: raw.droppedBracketTypes,
      }),
      isEnabled: readBoolean({ fallback: defaults.isEnabled, value: raw.isEnabled }),
      isEnabledByStrategy,
      longPathSegmentKeepCount: readCount({
        fallback: defaults.longPathSegmentKeepCount,
        minimum: 1,
        value: raw.longPathSegmentKeepCount,
      }),
      maxChars: readCount({ fallback: defaults.maxChars, minimum: 0, value: raw.maxChars }),
      shouldKeepImageAltText: readBoolean({
        fallback: defaults.shouldKeepImageAltText,
        value: raw.shouldKeepImageAltText,
      }),
      strippedBracketTypes: readBracketTypes({
        fallback: defaults.strippedBracketTypes,
        value: raw.strippedBracketTypes,
      }),
    }
  },
}
