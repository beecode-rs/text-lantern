import type { TextPreprocessor } from '#src/main/business/component/text-preprocessor/index'

export class TextPreprocessorStripCitations implements TextPreprocessor {
  process(params: { text: string }): string {
    const { text } = params
    const withoutNumeric = text.replace(/\[\s*\d[\dA-Za-z\s,.\u2013-]*\s*\]/g, '')

    return withoutNumeric.replace(/\[(?:citation\s+needed|edit|sic|ref|fn\s+\d+|note\s+\d+|nb\s+\d+)\]/gi, '')
  }
}
