import type { TextPreprocessor } from '#src/main/business/component/text-preprocessor/index'

export class TextPreprocessorStripUrlPrefixes implements TextPreprocessor {
  process(params: { text: string }): string {
    const { text } = params

    return text.replace(/\b(?:https?|ftps?|sftp|ssh|git|wss?|file):\/\//gi, '')
  }
}
