import { typeUtil } from '@beecode/msh-util/type-util'

import { TextPreprocessorCapCharacters } from '#src/main/business/component/text-preprocessor/_cap-characters'
import { TextPreprocessorDropBracketCharacters } from '#src/main/business/component/text-preprocessor/_drop-bracket-characters'
import { TextPreprocessorFormatNumbers } from '#src/main/business/component/text-preprocessor/_format-numbers'
import { TextPreprocessorShortenLongPaths } from '#src/main/business/component/text-preprocessor/_shorten-long-paths'
import { TextPreprocessorSpeakTags } from '#src/main/business/component/text-preprocessor/_speak-tags'
import { TextPreprocessorSplitCamelCase } from '#src/main/business/component/text-preprocessor/_split-camel-case'
import { TextPreprocessorStripBracketContent } from '#src/main/business/component/text-preprocessor/_strip-bracket-content'
import { TextPreprocessorStripCitations } from '#src/main/business/component/text-preprocessor/_strip-citations'
import { TextPreprocessorStripCodeBlocks } from '#src/main/business/component/text-preprocessor/_strip-code-blocks'
import { TextPreprocessorStripDecorations } from '#src/main/business/component/text-preprocessor/_strip-decorations'
import { TextPreprocessorStripEmails } from '#src/main/business/component/text-preprocessor/_strip-emails'
import { TextPreprocessorStripImages } from '#src/main/business/component/text-preprocessor/_strip-images'
import { TextPreprocessorStripInlineCode } from '#src/main/business/component/text-preprocessor/_strip-inline-code'
import { TextPreprocessorStripListMarkers } from '#src/main/business/component/text-preprocessor/_strip-list-markers'
import { TextPreprocessorStripTags } from '#src/main/business/component/text-preprocessor/_strip-tags'
import { TextPreprocessorStripUrlPrefixes } from '#src/main/business/component/text-preprocessor/_strip-url-prefixes'
import { TextPreprocessorTerminateLines } from '#src/main/business/component/text-preprocessor/_terminate-lines'
import { TextPreprocessorTidyWhitespace } from '#src/main/business/component/text-preprocessor/_tidy-whitespace'
import { TextPreprocessorUnwrapLinks } from '#src/main/business/component/text-preprocessor/_unwrap-links'
import { type TextPreprocessor } from '#src/main/business/component/text-preprocessor/index'
import { bracketTypeCatalog } from '#src/shared/text-preprocessing/bracket-type-catalog'
import { textPreprocessingStrategyCatalog } from '#src/shared/text-preprocessing/text-preprocessing-strategy-catalog'
import { type TextPreprocessing, TextPreprocessingStrategy } from '#src/shared/types'

export class TextPreprocessorService {
  processBeforeLanguageDetection(params: { preprocessing: TextPreprocessing; text: string }): string {
    const { preprocessing, text } = params
    if (!preprocessing.isEnabled) {
      return text.trim()
    }
    const strategies = this._listEnabledStrategies({ isLanguageDependent: false, langCode: null, preprocessing })

    return this._applyStrategies({ strategies, text }).trim()
  }

  processAfterLanguageDetection(params: {
    langCode: string | null
    preprocessing: TextPreprocessing
    text: string
  }): string {
    const { langCode, preprocessing, text } = params
    if (!preprocessing.isEnabled) {
      return text
    }
    const strategies = this._listEnabledStrategies({ isLanguageDependent: true, langCode, preprocessing })

    return this._applyStrategies({ strategies, text })
  }

  protected _listEnabledStrategies(params: {
    isLanguageDependent: boolean
    langCode: string | null
    preprocessing: TextPreprocessing
  }): TextPreprocessor[] {
    const { isLanguageDependent, langCode, preprocessing } = params

    return textPreprocessingStrategyCatalog
      .list()
      .filter((definition) => {
        return definition.isLanguageDependent === isLanguageDependent
      })
      .filter((definition) => {
        return preprocessing.isEnabledByStrategy[definition.id]
      })
      .map((definition) => {
        return this._strategyById({ id: definition.id, langCode, preprocessing })
      })
  }

  protected _applyStrategies(params: { strategies: TextPreprocessor[]; text: string }): string {
    const { strategies, text } = params

    return strategies.reduce((currentText, strategy) => {
      return strategy.process({ text: currentText })
    }, text)
  }

  protected _strategyById(params: {
    id: TextPreprocessingStrategy
    langCode: string | null
    preprocessing: TextPreprocessing
  }): TextPreprocessor {
    const { id, langCode, preprocessing } = params
    switch (id) {
      case TextPreprocessingStrategy.SPEAK_TAGS: {
        return new TextPreprocessorSpeakTags()
      }
      case TextPreprocessingStrategy.STRIP_CODE_BLOCKS: {
        return new TextPreprocessorStripCodeBlocks()
      }
      case TextPreprocessingStrategy.STRIP_INLINE_CODE: {
        return new TextPreprocessorStripInlineCode()
      }
      case TextPreprocessingStrategy.STRIP_IMAGES: {
        return new TextPreprocessorStripImages({ shouldKeepAltText: preprocessing.shouldKeepImageAltText })
      }
      case TextPreprocessingStrategy.UNWRAP_LINKS: {
        return new TextPreprocessorUnwrapLinks()
      }
      case TextPreprocessingStrategy.STRIP_TAGS: {
        return new TextPreprocessorStripTags()
      }
      case TextPreprocessingStrategy.STRIP_EMAILS: {
        return new TextPreprocessorStripEmails()
      }
      case TextPreprocessingStrategy.STRIP_URL_PREFIXES: {
        return new TextPreprocessorStripUrlPrefixes()
      }
      case TextPreprocessingStrategy.STRIP_CITATIONS: {
        return new TextPreprocessorStripCitations()
      }
      case TextPreprocessingStrategy.STRIP_LIST_MARKERS: {
        return new TextPreprocessorStripListMarkers()
      }
      case TextPreprocessingStrategy.TERMINATE_LINES: {
        return new TextPreprocessorTerminateLines()
      }
      case TextPreprocessingStrategy.STRIP_BRACKET_CONTENT: {
        return new TextPreprocessorStripBracketContent({
          bracketPairs: bracketTypeCatalog.toBracketPairs({ bracketTypes: preprocessing.strippedBracketTypes }),
        })
      }
      case TextPreprocessingStrategy.DROP_BRACKET_CHARACTERS: {
        return new TextPreprocessorDropBracketCharacters({
          bracketPairs: bracketTypeCatalog.toBracketPairs({ bracketTypes: preprocessing.droppedBracketTypes }),
        })
      }
      case TextPreprocessingStrategy.STRIP_DECORATIONS: {
        return new TextPreprocessorStripDecorations()
      }
      case TextPreprocessingStrategy.SHORTEN_LONG_PATHS: {
        return new TextPreprocessorShortenLongPaths({
          segmentKeepCount: preprocessing.longPathSegmentKeepCount,
        })
      }
      case TextPreprocessingStrategy.SPLIT_CAMEL_CASE: {
        return new TextPreprocessorSplitCamelCase()
      }
      case TextPreprocessingStrategy.TIDY_WHITESPACE: {
        return new TextPreprocessorTidyWhitespace()
      }
      case TextPreprocessingStrategy.CAP_CHARACTERS: {
        return new TextPreprocessorCapCharacters({ maxChars: preprocessing.maxChars })
      }
      case TextPreprocessingStrategy.FORMAT_NUMBERS: {
        return new TextPreprocessorFormatNumbers({ langCode })
      }
      default: {
        throw typeUtil.exhaustiveError('unsupported text preprocessing strategy', id)
      }
    }
  }
}
