import type { TextPreprocessor } from '#src/main/business/component/text-preprocessor/index'

export class TextPreprocessorTidyWhitespace implements TextPreprocessor {
  process(params: { text: string }): string {
    const { text } = params
    const collapsed = text
      .replace(/[ \t]+/g, ' ')
      .replace(/[ \t]+([.,;:!?])(?!\.\.)/g, '$1')
      .replace(/\n[ \t]+/g, '\n')
      .replace(/[ \t]+\n/g, '\n')

    return collapsed.replace(/\n{3,}/g, '\n\n')
  }
}
