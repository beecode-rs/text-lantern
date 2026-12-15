import type { TextPreprocessor } from '#src/main/business/component/text-preprocessor/index'

export class TextPreprocessorStripUrls implements TextPreprocessor {
  process(params: { text: string }): string {
    const { text } = params
    const withoutHttp = text.replace(/\bhttps?:\/\/\S+/g, '')
    const withoutWww = withoutHttp.replace(/\bwww\.\S+/g, '')

    return withoutWww.replace(/\b[a-z0-9][a-z0-9-]*(?:\.[a-z0-9][a-z0-9-]*)+(?:\/\S*)?/gi, (domain) => {
      return this._resolveDomainReplacement({ domain })
    })
  }

  protected _resolveDomainReplacement(params: { domain: string }): string {
    const { domain } = params
    const host = this._stripPath({ domain })
    const lastLabel = host.slice(host.lastIndexOf('.') + 1)
    if (/^[a-z]/i.test(lastLabel)) {
      return ''
    }

    return domain
  }

  protected _stripPath(params: { domain: string }): string {
    const { domain } = params
    const pathStart = domain.indexOf('/')
    if (pathStart === -1) {
      return domain
    }

    return domain.slice(0, pathStart)
  }
}
