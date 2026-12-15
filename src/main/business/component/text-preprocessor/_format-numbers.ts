import type { TextPreprocessor } from '#src/main/business/component/text-preprocessor/index'

export class TextPreprocessorFormatNumbers implements TextPreprocessor {
  protected readonly _langCode: string | null

  constructor(params: { langCode: string | null }) {
    this._langCode = params.langCode
  }

  process(params: { text: string }): string {
    const { text } = params
    const decimalSeparator = this._resolveDecimalSeparator()

    return text.replace(/(?<![\p{L}\p{N}_])(?<!\d[.,])\d+(?:[.,]\d+)+(?![\p{L}\p{N}_])(?![.,]\d)/gu, (candidate) => {
      return this._formatCandidate({ candidate, decimalSeparator })
    })
  }

  protected _areThousandsGroups(params: { parts: string[] }): boolean {
    const [first = '', ...rest] = params.parts
    const isFirstValid = first.length >= 1 && first.length <= 3
    const areRestValid = rest.every((part) => {
      return part.length === 3
    })

    return isFirstValid && areRestValid
  }

  protected _formatCandidate(params: { candidate: string; decimalSeparator: string | null }): string {
    const { candidate, decimalSeparator } = params
    const parts = candidate.split(/[.,]/)
    const separators = candidate.match(/[.,]/g) ?? []
    const lastSeparator = separators.at(-1) ?? '.'
    const decimal = decimalSeparator ?? lastSeparator
    const groupSeparators = new Set(separators.slice(0, -1))
    if (separators.length === 1) {
      const [integerPart = '', fractionPart = ''] = parts
      const isThousands = this._areThousandsGroups({ parts }) && !integerPart.startsWith('0')
      if (isThousands) {
        return `${integerPart}${fractionPart}`
      }

      return `${integerPart}${decimal}${fractionPart}`
    }
    if (groupSeparators.size !== 1) {
      return candidate
    }
    if (!groupSeparators.has(lastSeparator)) {
      const integerParts = parts.slice(0, -1)
      if (!this._areThousandsGroups({ parts: integerParts })) {
        return candidate
      }

      return `${integerParts.join('')}${decimal}${parts.at(-1) ?? ''}`
    }
    if (!this._areThousandsGroups({ parts })) {
      return candidate
    }

    return parts.join('')
  }

  protected _resolveDecimalSeparator(): string | null {
    const periodLanguages = [
      'en',
      'zh',
      'ja',
      'ko',
      'th',
      'hi',
      'bn',
      'gu',
      'kn',
      'ta',
      'te',
      'ur',
      'tl',
      'ms',
      'he',
      'am',
      'my',
      'ga',
    ]
    const commaLanguages = [
      'sr',
      'hr',
      'bs',
      'me',
      'mk',
      'ru',
      'be',
      'uk',
      'bg',
      'cs',
      'sk',
      'pl',
      'sl',
      'hu',
      'ro',
      'de',
      'fr',
      'it',
      'es',
      'pt',
      'nl',
      'da',
      'no',
      'sv',
      'fi',
      'is',
      'et',
      'lv',
      'lt',
      'el',
      'tr',
      'tk',
      'kk',
      'hy',
      'id',
      'vi',
      'ca',
      'eo',
      'km',
      'rn',
    ]
    if (this._langCode === null) {
      return null
    }
    const primary = this._langCode.toLowerCase().split(/[-_]/).at(0) ?? ''
    if (periodLanguages.includes(primary)) {
      return '.'
    }
    if (commaLanguages.includes(primary)) {
      return ','
    }

    return null
  }
}
