import type { TextPreprocessor } from '#src/main/business/component/text-preprocessor/index'
import type { BracketPair } from '#src/shared/text-preprocessing/bracket-type-catalog'

export class TextPreprocessorDropBracketCharacters implements TextPreprocessor {
  protected readonly _bracketPairs: readonly BracketPair[]

  constructor(params: { bracketPairs: readonly BracketPair[] }) {
    this._bracketPairs = params.bracketPairs
  }

  process(params: { text: string }): string {
    const { text } = params
    const characters = this._bracketPairs.flatMap((bracketPair) => {
      return [bracketPair.close, bracketPair.open]
    })

    return characters.reduce((currentText, character) => {
      return currentText.replaceAll(character, '')
    }, text)
  }
}
