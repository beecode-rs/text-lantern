import type { TextPreprocessor } from '#src/main/business/component/text-preprocessor/index'

export class TextPreprocessorCapCharacters implements TextPreprocessor {
  protected readonly _maxChars: number

  constructor(params: { maxChars: number }) {
    this._maxChars = params.maxChars
  }

  process(params: { text: string }): string {
    const { text } = params
    const trimmed = text.trim()
    if (this._maxChars > 0 && trimmed.length > this._maxChars) {
      return `${trimmed.slice(0, this._maxChars)} …`
    }

    return trimmed
  }
}
