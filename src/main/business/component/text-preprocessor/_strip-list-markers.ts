import type { TextPreprocessor } from '#src/main/business/component/text-preprocessor/index'

export class TextPreprocessorStripListMarkers implements TextPreprocessor {
  process(params: { text: string }): string {
    const { text } = params

    return text.replace(/^[ \t]*(?:[-*+•◦▪●‣·\u2013\u2014]|#{1,6}|>)[ \t\u00A0]*|^[ \t]*\d+[.)][ \t]+/gm, '')
  }
}
