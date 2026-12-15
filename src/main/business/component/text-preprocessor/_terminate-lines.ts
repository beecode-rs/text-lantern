import type { TextPreprocessor } from '#src/main/business/component/text-preprocessor/index'

export class TextPreprocessorTerminateLines implements TextPreprocessor {
  process(params: { text: string }): string {
    const { text } = params
    const lines = text.split('\n')

    return lines
      .map((line, index) => {
        return this._terminateLineIfClosing({ index, line, lines })
      })
      .join('\n')
  }

  protected _closeLine(params: { body: string; line: string }): string {
    const { body, line } = params
    if (line.endsWith('\r')) {
      return `${body}.\r`
    }

    return `${body}.`
  }

  protected _isLineClosing(params: { index: number; lines: string[] }): boolean {
    const { index, lines } = params
    if (lines[index].trim() === '') {
      return false
    }
    if (/^\s*#{1,6}\s/.test(lines[index])) {
      return true
    }
    const nextLine = lines.at(index + 1)
    if (nextLine === undefined || nextLine.trim() === '') {
      return true
    }

    return /^\s*(?:(?:[-*+>]|#{1,6}|\d{1,3}[.)]|[a-zA-Z][.)])\s+|[\u2022\u25E6\u25AA\u25CF\u2023\u00B7\u2013\u2014])/.test(
      nextLine,
    )
  }

  protected _terminateLine(params: { line: string }): string {
    const { line } = params
    const body = line.trimEnd()
    if (!/[\p{L}\p{N}]["'”’)\]}*_~]*$/u.test(body)) {
      return line
    }

    return this._closeLine({ body, line })
  }

  protected _terminateLineIfClosing(params: { index: number; line: string; lines: string[] }): string {
    const { index, line, lines } = params
    if (!this._isLineClosing({ index, lines })) {
      return line
    }

    return this._terminateLine({ line })
  }
}
