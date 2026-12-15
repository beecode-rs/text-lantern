import type { TextPreprocessor } from '#src/main/business/component/text-preprocessor/index'

export class TextPreprocessorStripImages implements TextPreprocessor {
  protected readonly _shouldKeepAltText: boolean

  constructor(params: { shouldKeepAltText: boolean }) {
    this._shouldKeepAltText = params.shouldKeepAltText
  }

  process(params: { text: string }): string {
    const { text } = params

    return text.replace(/!\[([^\]]*)\]\([^)]*\)/g, (_image, altText: string) => {
      if (this._shouldKeepAltText) {
        return altText
      }

      return ''
    })
  }
}
