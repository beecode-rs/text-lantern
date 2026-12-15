import { TextPreprocessorService } from '#src/main/business/component/text-preprocessor/service'
import { langUtil } from '#src/main/util/lang-util'
import { type Lang, type LanguageBinding, type PreprocessTextResult, type Settings } from '#src/shared/types'

type PreparedUtterance = PreprocessTextResult & { binding: LanguageBinding | null }

export const utteranceUseCase = {
  prepare: (params: { lang: Lang; settings: Settings; text: string }): PreparedUtterance => {
    const { lang, settings, text } = params
    const { textPreprocessing } = settings
    const preprocessor = new TextPreprocessorService()

    const preprocessedText = preprocessor.processBeforeLanguageDetection({ preprocessing: textPreprocessing, text })
    if (preprocessedText.length === 0) {
      return { binding: null, langCode: null, text: '' }
    }

    const binding = langUtil.resolveVoice({ lang, settings, text: preprocessedText })
    const langCode = binding?.langCode ?? null
    const formattedText = preprocessor.processAfterLanguageDetection({
      langCode,
      preprocessing: textPreprocessing,
      text: preprocessedText,
    })

    return { binding, langCode, text: formattedText }
  },
}
