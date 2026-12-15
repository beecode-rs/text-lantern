import { textPreprocessingStrategyCatalog } from '#src/shared/text-preprocessing/text-preprocessing-strategy-catalog'
import { type TextPreprocessing, TextPreprocessingStrategy } from '#src/shared/types'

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
  TextPreprocessingStrategy.STRIP_URLS,
  TextPreprocessingStrategy.STRIP_CITATIONS,
  TextPreprocessingStrategy.TERMINATE_LINES,
  TextPreprocessingStrategy.STRIP_LIST_MARKERS,
  TextPreprocessingStrategy.STRIP_DECORATIONS,
  TextPreprocessingStrategy.TIDY_WHITESPACE,
]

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
      isEnabled: true,
      isEnabledByStrategy,
      longPathSegmentKeepCount: defaults.longPathSegmentKeepCount,
      maxChars,
    }
  },

  withDefaults(params: { defaults: TextPreprocessing; raw: unknown }): TextPreprocessing {
    const { defaults } = params
    const raw = toRecord(params.raw)
    const rawByStrategy = toRecord(raw.isEnabledByStrategy)
    const isEnabledByStrategy = Object.fromEntries(
      textPreprocessingStrategyCatalog.list().map((definition) => {
        const fallback = defaults.isEnabledByStrategy[definition.id]

        return [definition.id, readBoolean({ fallback, value: rawByStrategy[definition.id] })]
      }),
    ) as Record<TextPreprocessingStrategy, boolean>

    return {
      isEnabled: readBoolean({ fallback: defaults.isEnabled, value: raw.isEnabled }),
      isEnabledByStrategy,
      longPathSegmentKeepCount: readCount({
        fallback: defaults.longPathSegmentKeepCount,
        minimum: 1,
        value: raw.longPathSegmentKeepCount,
      }),
      maxChars: readCount({ fallback: defaults.maxChars, minimum: 0, value: raw.maxChars }),
    }
  },
}
