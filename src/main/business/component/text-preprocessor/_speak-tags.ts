import type { TextPreprocessor } from '#src/main/business/component/text-preprocessor/index'

export class TextPreprocessorSpeakTags implements TextPreprocessor {
  process(params: { text: string }): string {
    const { text } = params

    return text.replace(/<\/?([A-Za-z][\w-]*)(?:\s[^<>]*)?\/?>/g, (tag: string, tagName: string, offset: number) => {
      const tagEndOffset = offset + tag.length
      const leadingSpace = this._resolvePaddingSpace({ adjacentCharacter: text.charAt(offset - 1) })
      const trailingSpace = this._resolvePaddingSpace({ adjacentCharacter: text.charAt(tagEndOffset) })

      return `${leadingSpace}tag ${tagName}${trailingSpace}`
    })
  }

  protected _resolvePaddingSpace(params: { adjacentCharacter: string }): string {
    const { adjacentCharacter } = params
    if (adjacentCharacter === '' || /\s/.test(adjacentCharacter)) {
      return ''
    }

    return ' '
  }
}
