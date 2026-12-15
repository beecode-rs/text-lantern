import type { TextPreprocessor } from '#src/main/business/component/text-preprocessor/index'

export class TextPreprocessorStripEmails implements TextPreprocessor {
  process(params: { text: string }): string {
    const { text } = params

    return text.replace(/\b[\w.+-]+@[\w.-]+\.\w+\b/g, '')
  }
}
