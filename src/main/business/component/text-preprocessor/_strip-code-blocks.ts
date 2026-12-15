import type { TextPreprocessor } from '#src/main/business/component/text-preprocessor/index'

export class TextPreprocessorStripCodeBlocks implements TextPreprocessor {
  process(params: { text: string }): string {
    const { text } = params

    return text.replace(/```.*?```/gs, '')
  }
}
