import type { TextPreprocessor } from '#src/main/business/component/text-preprocessor/index'
import type { BracketPair } from '#src/shared/text-preprocessing/bracket-type-catalog'

export class TextPreprocessorStripBracketContent implements TextPreprocessor {
  protected readonly _bracketPairs: readonly BracketPair[]

  constructor(params: { bracketPairs: readonly BracketPair[] }) {
    this._bracketPairs = params.bracketPairs
  }

  process(params: { text: string }): string {
    const { text } = params

    return this._bracketPairs.reduce((currentText, bracketPair) => {
      return currentText.replace(this._toContentPattern({ bracketPair }), '')
    }, text)
  }

  protected _escapePattern(params: { value: string }): string {
    const { value } = params

    return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
  }

  protected _toContentPattern(params: { bracketPair: BracketPair }): RegExp {
    const { close, open } = params.bracketPair
    const escapedClose = this._escapePattern({ value: close })
    const escapedOpen = this._escapePattern({ value: open })

    return new RegExp(`${escapedOpen}[^${escapedClose}]*${escapedClose}`, 'g')
  }
}
