import type { TextPreprocessor } from '#src/main/business/component/text-preprocessor/index'

export class TextPreprocessorStripBracketContent implements TextPreprocessor {
  process(params: { text: string }): string {
    const { text } = params
    const withoutParentheses = text.replace(/\([^)]*\)/g, '')
    const withoutSquareBrackets = withoutParentheses.replace(/\[[^\]]*\]/g, '')

    return withoutSquareBrackets.replace(/\{[^}]*\}/g, '')
  }
}
