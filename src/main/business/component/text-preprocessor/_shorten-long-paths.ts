import type { TextPreprocessor } from '#src/main/business/component/text-preprocessor/index'

export class TextPreprocessorShortenLongPaths implements TextPreprocessor {
  protected readonly _segmentKeepCount: number

  constructor(params: { segmentKeepCount: number }) {
    this._segmentKeepCount = params.segmentKeepCount
  }

  process(params: { text: string }): string {
    const { text } = params

    return text.replace(/\S+/g, (token) => {
      return this._shortenToken({ token })
    })
  }

  protected _findSeparator(params: { body: string }): string | null {
    const { body } = params
    if (body.includes('/')) {
      return '/'
    }
    if (body.includes('\\')) {
      return '\\'
    }

    return null
  }

  protected _shortenToken(params: { token: string }): string {
    const { token } = params
    if (token.includes('://')) {
      return token
    }
    const trailing = /[,.;:!?)]+$/.exec(token)?.[0] ?? ''
    const body = token.slice(0, token.length - trailing.length)
    const separator = this._findSeparator({ body })
    if (separator === null) {
      return token
    }
    const segments = body.split(separator).filter((segment) => {
      return segment.length > 0
    })
    if (segments.length <= this._segmentKeepCount) {
      return token
    }
    const hasLetter = segments.some((segment) => {
      return /\p{L}/u.test(segment)
    })
    if (!hasLetter) {
      return token
    }
    const kept = segments.slice(-this._segmentKeepCount).join(separator)

    return `...${separator}${kept}${trailing}`
  }
}
