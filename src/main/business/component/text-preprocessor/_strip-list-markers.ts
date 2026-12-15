import type { TextPreprocessor } from '#src/main/business/component/text-preprocessor/index'

export class TextPreprocessorStripListMarkers implements TextPreprocessor {
  process(params: { text: string }): string {
    const { text } = params

    return text.replace(/^[ \t]*(?:[-*+]|#{1,6}|>)[ \t]*|^[ \t]*\d+[.)][ \t]+/gm, '')
  }
}
