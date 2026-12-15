import type { TextPreprocessor } from '#src/main/business/component/text-preprocessor/index'

export class TextPreprocessorUnwrapLinks implements TextPreprocessor {
  process(params: { text: string }): string {
    const { text } = params

    return text.replace(/\[([^\]]+)\]\([^)]*\)/g, '$1')
  }
}
