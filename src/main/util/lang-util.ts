import { detect } from 'tinyld'

import { languageCatalogSingleton } from '#src/shared/language/language-catalog'
import type { Lang, LanguageBinding, Settings } from '#src/shared/types'

const LANGUAGE_DETECTION_MAX_CHARS = 20000

const TTS_LANGUAGE_CODES = new Set<string>(
  languageCatalogSingleton()
    .list()
    .map((language) => {
      return language.code
    }),
)

export const langUtil = {
  _resolveLangCode(params: { lang: Lang; text: string }): string | null {
    if (params.lang === 'auto') {
      return this.detectLang({ text: params.text })
    }

    return params.lang
  },

  detectLang(params: { text: string }): string | null {
    const { text } = params
    const code = detect(text.slice(0, LANGUAGE_DETECTION_MAX_CHARS))
    if (!TTS_LANGUAGE_CODES.has(code)) {
      return null
    }

    return code
  },

  predictVoice(params: { hintLangCode: string; lang: Lang; settings: Settings }): LanguageBinding | null {
    const { hintLangCode, lang, settings } = params
    if (lang === 'auto') {
      const hinted = settings.languageBindings.find((binding) => {
        return binding.langCode === hintLangCode
      })
      if (hinted) {
        return hinted
      }
    }

    return this.resolveVoice({ lang, settings, text: '' })
  },

  resolveVoice(params: { lang: Lang; text: string; settings: Settings }): LanguageBinding | null {
    const code = this._resolveLangCode({ lang: params.lang, text: params.text })
    const matched = params.settings.languageBindings.find((binding) => {
      return binding.langCode === code
    })
    if (matched) {
      return matched
    }
    if (code !== null) {
      const interchangeable = params.settings.languageBindings.find((binding) => {
        return languageCatalogSingleton().isSameLanguageGroup({ a: binding.langCode, b: code })
      })
      if (interchangeable) {
        return interchangeable
      }
    }
    if (params.lang === 'auto') {
      const fallback = params.settings.languageBindings.find((binding) => {
        return binding.langCode === params.settings.fallbackLang
      })
      if (fallback) {
        return fallback
      }
    }

    return params.settings.languageBindings[0] ?? null
  },

  voiceLang(params: { name: string }): string {
    const lower = params.name.toLowerCase()
    const separator = lower.search(/[-_]/)
    if (separator <= 0) {
      return lower
    }

    return lower.slice(0, separator)
  },
}
