import type { TextPreprocessor } from '#src/main/business/component/text-preprocessor/index'

export class TextPreprocessorSplitCamelCase implements TextPreprocessor {
  process(params: { text: string }): string {
    const { text } = params

    return text.replace(/(\p{Ll})(?=\p{Lu})|(\p{Lu})(?=\p{Lu}\p{Ll})/gu, '$& ')
  }
}
