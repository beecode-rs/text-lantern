type RichTextList = { counter: number; isOrdered: boolean }

type RichTextState = { cells: number; depths: Record<string, number>; lists: RichTextList[]; output: string }

type RichTextTag = {
  attributes: string
  isClosing: boolean
  isSelfClosing: boolean
  name: string
  sourceLength: number
}

type RichTextToken = { isTag: false; text: string } | { isTag: true; tag: RichTextTag }

export class RichText {
  protected readonly _cellNames = new Set(['td', 'th'])

  protected readonly _commentRegex = /<!--[\s\S]*?(?:-->|$)/g

  protected readonly _hiddenAttributeRegex = /(?:^|\s)hidden(?=[\s=>]|$)|display\s*:\s*none/i

  protected readonly _lineNames = new Set(['dd', 'dt', 'option', 'summary', 'tr'])

  protected readonly _listStartRegex = /\bstart\s*=\s*(?:"(-?\d+)"|'(-?\d+)'|(-?\d+))/i

  protected readonly _markupRegex = /^[!?][^>]*>/

  protected readonly _namedEntities: Record<string, string | undefined> = Object.fromEntries([
    ['Aacute', '\u00C1'],
    ['aacute', '\u00E1'],
    ['Acirc', '\u00C2'],
    ['acirc', '\u00E2'],
    ['acute', '\u00B4'],
    ['AElig', '\u00C6'],
    ['aelig', '\u00E6'],
    ['Agrave', '\u00C0'],
    ['agrave', '\u00E0'],
    ['amp', '&'],
    ['apos', "'"],
    ['Aring', '\u00C5'],
    ['aring', '\u00E5'],
    ['Atilde', '\u00C3'],
    ['atilde', '\u00E3'],
    ['Auml', '\u00C4'],
    ['auml', '\u00E4'],
    ['bdquo', '\u201E'],
    ['brvbar', '\u00A6'],
    ['bull', '\u2022'],
    ['Ccedil', '\u00C7'],
    ['ccedil', '\u00E7'],
    ['cedil', '\u00B8'],
    ['cent', '\u00A2'],
    ['circ', '\u02C6'],
    ['copy', '\u00A9'],
    ['curren', '\u00A4'],
    ['dagger', '\u2020'],
    ['Dagger', '\u2021'],
    ['deg', '\u00B0'],
    ['divide', '\u00F7'],
    ['Eacute', '\u00C9'],
    ['eacute', '\u00E9'],
    ['Ecirc', '\u00CA'],
    ['ecirc', '\u00EA'],
    ['Egrave', '\u00C8'],
    ['egrave', '\u00E8'],
    ['emsp', ' '],
    ['ensp', ' '],
    ['ETH', '\u00D0'],
    ['eth', '\u00F0'],
    ['Euml', '\u00CB'],
    ['euml', '\u00EB'],
    ['euro', '\u20AC'],
    ['fnof', '\u0192'],
    ['frac12', '\u00BD'],
    ['frac14', '\u00BC'],
    ['frac34', '\u00BE'],
    ['ge', '\u2265'],
    ['gt', '>'],
    ['hellip', '\u2026'],
    ['Iacute', '\u00CD'],
    ['iacute', '\u00ED'],
    ['Icirc', '\u00CE'],
    ['icirc', '\u00EE'],
    ['iexcl', '\u00A1'],
    ['Igrave', '\u00CC'],
    ['igrave', '\u00EC'],
    ['infin', '\u221E'],
    ['iquest', '\u00BF'],
    ['Iuml', '\u00CF'],
    ['iuml', '\u00EF'],
    ['laquo', '\u00AB'],
    ['larr', '\u2190'],
    ['ldquo', '\u201C'],
    ['le', '\u2264'],
    ['lrm', ''],
    ['lsquo', '\u2018'],
    ['lt', '<'],
    ['macr', '\u00AF'],
    ['mdash', '\u2014'],
    ['micro', '\u00B5'],
    ['middot', '\u00B7'],
    ['minus', '\u2212'],
    ['nbsp', '\u00A0'],
    ['ndash', '\u2013'],
    ['ne', '\u2260'],
    ['Ntilde', '\u00D1'],
    ['ntilde', '\u00F1'],
    ['Oacute', '\u00D3'],
    ['oacute', '\u00F3'],
    ['Ocirc', '\u00D4'],
    ['ocirc', '\u00F4'],
    ['OElig', '\u0152'],
    ['oelig', '\u0153'],
    ['Ograve', '\u00D2'],
    ['ograve', '\u00F2'],
    ['ordf', '\u00AA'],
    ['ordm', '\u00BA'],
    ['Oslash', '\u00D8'],
    ['oslash', '\u00F8'],
    ['Otilde', '\u00D5'],
    ['otilde', '\u00F5'],
    ['Ouml', '\u00D6'],
    ['ouml', '\u00F6'],
    ['para', '\u00B6'],
    ['permil', '\u2030'],
    ['plusmn', '\u00B1'],
    ['pound', '\u00A3'],
    ['prime', '\u2032'],
    ['Prime', '\u2033'],
    ['quot', '"'],
    ['raquo', '\u00BB'],
    ['rarr', '\u2192'],
    ['rdquo', '\u201D'],
    ['reg', '\u00AE'],
    ['rlm', ''],
    ['rsaquo', '\u203A'],
    ['rsquo', '\u2019'],
    ['sbquo', '\u201A'],
    ['Scaron', '\u0160'],
    ['scaron', '\u0161'],
    ['sect', '\u00A7'],
    ['shy', ''],
    ['sup1', '\u00B9'],
    ['sup2', '\u00B2'],
    ['sup3', '\u00B3'],
    ['szlig', '\u00DF'],
    ['thinsp', ' '],
    ['THORN', '\u00DE'],
    ['thorn', '\u00FE'],
    ['times', '\u00D7'],
    ['trade', '\u2122'],
    ['Uacute', '\u00DA'],
    ['uacute', '\u00FA'],
    ['uarr', '\u2191'],
    ['Ucirc', '\u00DB'],
    ['ucirc', '\u00FB'],
    ['Ugrave', '\u00D9'],
    ['ugrave', '\u00F9'],
    ['uml', '\u00A8'],
    ['Uuml', '\u00DC'],
    ['uuml', '\u00FC'],
    ['Yacute', '\u00DD'],
    ['yacute', '\u00FD'],
    ['yen', '\u00A5'],
    ['yuml', '\u00FF'],
    ['zwj', ''],
    ['zwnj', ''],
  ])

  protected readonly _paragraphNames = new Set([
    'address',
    'article',
    'aside',
    'blockquote',
    'caption',
    'center',
    'details',
    'dialog',
    'div',
    'dl',
    'fieldset',
    'figcaption',
    'figure',
    'footer',
    'form',
    'h1',
    'h2',
    'h3',
    'h4',
    'h5',
    'h6',
    'header',
    'hgroup',
    'legend',
    'main',
    'nav',
    'ol',
    'p',
    'pre',
    'section',
    'table',
    'ul',
  ])

  protected readonly _skippedNames = new Set([
    'audio',
    'canvas',
    'embed',
    'frame',
    'frameset',
    'head',
    'iframe',
    'math',
    'noembed',
    'noframes',
    'noscript',
    'object',
    'script',
    'select',
    'style',
    'svg',
    'template',
    'textarea',
    'title',
    'video',
  ])

  protected readonly _tagRegex = /^(\/?)([A-Za-z][^\s/>]*)((?:"[^"]*"|'[^']*'|[^>"'])*?)(\/?)>/

  htmlToText(params: { html: string }): string {
    const { html } = params
    const tokens = this._tokenizeHtml({ html })
    const state = tokens.reduce((current: RichTextState, token: RichTextToken): RichTextState => {
      return this._applyToken({ state: current, token })
    }, this._createInitialState())

    return this._normalizeText({ text: state.output })
  }

  richTextToText(params: { html: string; text: string }): string {
    const { html, text } = params
    if (html === '') {
      return text
    }
    const structured = this.htmlToText({ html })
    const structuredLength = this._countSignificantCharacters({ text: structured })
    const plainLength = this._countSignificantCharacters({ text })
    if (structured !== '' && structuredLength * 2 >= plainLength) {
      return structured
    }

    return text
  }

  protected _advanceItemCounter(params: { lists: RichTextList[] }): RichTextList[] {
    const { lists } = params
    const list = lists.at(-1)
    if (!list?.isOrdered) {
      return lists
    }

    return [...lists.slice(0, -1), { ...list, counter: list.counter + 1 }]
  }

  protected _advanceTrackedDepth(params: {
    depthKey: string
    depths: Record<string, number>
    tag: RichTextTag
  }): Record<string, number> {
    const { depthKey, depths, tag } = params
    if (tag.isSelfClosing) {
      return depths
    }
    const depth = depths[depthKey] ?? 0
    if (tag.isClosing) {
      if (depth === 0) {
        return depths
      }

      return { ...depths, [depthKey]: depth - 1 }
    }

    return { ...depths, [depthKey]: depth + 1 }
  }

  protected _applyTag(params: { state: RichTextState; tag: RichTextTag }): RichTextState {
    const { state, tag } = params
    const depthKey = this._resolveTrackedDepthKey({ state, tag })
    if (depthKey !== undefined) {
      return this._trackTag({ depthKey, state, tag })
    }
    if (this._isHidden({ state })) {
      return state
    }
    const withList = this._trackList({ state, tag })
    const boundaryState = this._resolveBoundaryState({ state, tag, withList })
    const boundary = this._resolveBoundaryOfTag({ state: boundaryState, tag })
    const withItem = this._trackListItem({ state: withList, tag })
    const withCells = this._trackCells({ state: withItem, tag })

    return { ...withCells, output: withCells.output + boundary }
  }

  protected _applyToken(params: { state: RichTextState; token: RichTextToken }): RichTextState {
    const { state, token } = params
    if (token.isTag) {
      return this._applyTag({ state, tag: token.tag })
    }
    if (this._isHidden({ state })) {
      return state
    }

    return { ...state, output: state.output + token.text }
  }

  protected _codePointToChar(params: { codePoint: number; entity: string }): string {
    const { codePoint, entity } = params
    const isSurrogate = codePoint >= 0xd800 && codePoint <= 0xdfff
    if (isSurrogate || codePoint > 0x10ffff || codePoint === 0) {
      return entity
    }

    return String.fromCodePoint(codePoint)
  }

  protected _countSignificantCharacters(params: { text: string }): number {
    const { text } = params

    return text.replace(/\s+/g, '').length
  }

  protected _createInitialState(): RichTextState {
    return { cells: 0, depths: {}, lists: [], output: '' }
  }

  protected _createListForTag(params: { attributes: string; name: string }): RichTextList {
    const { attributes, name } = params
    if (name === 'ol') {
      return { counter: this._resolveListStart({ attributes }), isOrdered: true }
    }

    return { counter: 0, isOrdered: false }
  }

  protected _decodeEntities(params: { text: string }): string {
    const { text } = params
    const withDecimal = text.replace(/&#(\d+);?/g, (entity: string, digits: string): string => {
      return this._codePointToChar({ codePoint: Number(digits), entity })
    })
    const withNumeric = withDecimal.replace(/&#x([0-9a-f]+);?/gi, (entity: string, digits: string): string => {
      return this._codePointToChar({ codePoint: Number.parseInt(digits, 16), entity })
    })

    return withNumeric.replace(/&([a-zA-Z][a-zA-Z0-9]*);/g, (entity: string, name: string): string => {
      const character = this._namedEntities[name]
      if (character === undefined) {
        return entity
      }

      return character
    })
  }

  protected _flattenWhitespace(params: { text: string }): string {
    const { text } = params

    return text.replace(/\s+/g, ' ')
  }

  protected _isHidden(params: { state: RichTextState }): boolean {
    const { state } = params

    return Object.values(state.depths).some((depth) => {
      return depth > 0
    })
  }

  protected _normalizeText(params: { text: string }): string {
    const { text } = params

    return this._decodeEntities({ text })
      .replace(/[\u00AD\u200B-\u200D\u2060\uFEFF]/g, '')
      .replace(/[\u00A0\u2007\u202F]/g, ' ')
      .replace(/[^\S\n]+/g, ' ')
      .replace(/ *\n */g, '\n')
      .replace(/\n{3,}/g, '\n\n')
      .trim()
  }

  protected _parseTagFromSegment(params: { segment: string }): RichTextTag | undefined {
    const { segment } = params
    const match = this._tagRegex.exec(segment)
    if (match === null) {
      return undefined
    }

    return {
      attributes: match.at(3) ?? '',
      isClosing: match.at(1) === '/',
      isSelfClosing: match.at(4) === '/',
      name: (match.at(2) ?? '').toLowerCase(),
      sourceLength: match[0].length,
    }
  }

  protected _resolveBoundaryOfTag(params: { state: RichTextState; tag: RichTextTag }): string {
    const { state, tag } = params
    switch (tag.name) {
      case 'br': {
        return this._resolveOpeningBoundary({ boundary: '\n', tag })
      }
      case 'hr': {
        return this._resolveOpeningBoundary({ boundary: this._resolveParagraphBoundary({ state }), tag })
      }
      case 'li': {
        return this._resolveOpeningBoundary({ boundary: this._resolveListItemLead({ lists: state.lists }), tag })
      }
      default: {
        return this._resolveContainerBoundary({ state, tag })
      }
    }
  }

  protected _resolveBoundaryState(params: {
    state: RichTextState
    tag: RichTextTag
    withList: RichTextState
  }): RichTextState {
    const { state, tag, withList } = params
    if (tag.isClosing) {
      return withList
    }

    return state
  }

  protected _resolveCellLead(params: { cells: number }): string {
    const { cells } = params
    if (cells === 0) {
      return ''
    }

    return ', '
  }

  protected _resolveContainerBoundary(params: { state: RichTextState; tag: RichTextTag }): string {
    const { state, tag } = params
    const { name } = tag
    if (this._cellNames.has(name)) {
      return this._resolveOpeningBoundary({ boundary: this._resolveCellLead({ cells: state.cells }), tag })
    }
    if (this._lineNames.has(name)) {
      return this._resolveOpeningBoundary({ boundary: '\n', tag })
    }
    if (this._paragraphNames.has(name)) {
      return this._resolveParagraphBoundary({ state })
    }

    return ''
  }

  protected _resolveListItemLead(params: { lists: RichTextList[] }): string {
    const { lists } = params
    const list = lists.at(-1)
    if (list === undefined) {
      return '\n'
    }
    if (list.isOrdered) {
      return `\n${String(list.counter)}. `
    }

    return '\n\u2022 '
  }

  protected _resolveListStart(params: { attributes: string }): number {
    const { attributes } = params
    const match = this._listStartRegex.exec(attributes)
    const digits = match?.at(1) ?? match?.at(2) ?? match?.at(3)
    const start = Number(digits)
    if (digits === undefined || !Number.isFinite(start)) {
      return 1
    }

    return start
  }

  protected _resolveOpeningBoundary(params: { boundary: string; tag: RichTextTag }): string {
    const { boundary, tag } = params
    if (tag.isClosing) {
      return ''
    }

    return boundary
  }

  protected _resolveParagraphBoundary(params: { state: RichTextState }): string {
    const { state } = params
    if (state.lists.length > 0) {
      return ' '
    }

    return '\n\n'
  }

  protected _resolveTrackedDepthKey(params: { state: RichTextState; tag: RichTextTag }): string | undefined {
    const { state, tag } = params
    const { attributes, isClosing, isSelfClosing, name } = tag
    if (this._skippedNames.has(name)) {
      return `skip:${name}`
    }
    const hiddenDepthKey = `hidden:${name}`
    const isHiddenElement = !isClosing && !isSelfClosing && this._hiddenAttributeRegex.test(attributes)
    if ((state.depths[hiddenDepthKey] ?? 0) > 0 || isHiddenElement) {
      return hiddenDepthKey
    }

    return undefined
  }

  protected _tokenizeHtml(params: { html: string }): RichTextToken[] {
    const { html } = params

    return html
      .replace(this._commentRegex, '')
      .split('<')
      .flatMap((segment, index): RichTextToken[] => {
        return this._tokenizeSegment({ index, segment })
      })
  }

  protected _tokenizeSegment(params: { index: number; segment: string }): RichTextToken[] {
    const { index, segment } = params
    if (index === 0) {
      return [{ isTag: false, text: this._flattenWhitespace({ text: segment }) }]
    }
    const markup = this._markupRegex.exec(segment)
    if (markup !== null) {
      return [{ isTag: false, text: this._flattenWhitespace({ text: segment.slice(markup[0].length) }) }]
    }
    const tag = this._parseTagFromSegment({ segment })
    if (tag === undefined) {
      return [{ isTag: false, text: this._flattenWhitespace({ text: `<${segment}` }) }]
    }

    return [
      { isTag: true, tag },
      { isTag: false, text: this._flattenWhitespace({ text: segment.slice(tag.sourceLength) }) },
    ]
  }

  protected _trackCells(params: { state: RichTextState; tag: RichTextTag }): RichTextState {
    const { state, tag } = params
    const { isClosing, name } = tag
    if (name === 'tr') {
      return { ...state, cells: 0 }
    }
    if (this._cellNames.has(name) && !isClosing) {
      return { ...state, cells: state.cells + 1 }
    }

    return state
  }

  protected _trackList(params: { state: RichTextState; tag: RichTextTag }): RichTextState {
    const { state, tag } = params
    const { attributes, isClosing, name } = tag
    if (name !== 'ol' && name !== 'ul') {
      return state
    }
    if (isClosing) {
      return { ...state, lists: state.lists.slice(0, -1) }
    }

    return { ...state, lists: [...state.lists, this._createListForTag({ attributes, name })] }
  }

  protected _trackListItem(params: { state: RichTextState; tag: RichTextTag }): RichTextState {
    const { state, tag } = params
    if (tag.name === 'li' && !tag.isClosing) {
      return { ...state, lists: this._advanceItemCounter({ lists: state.lists }) }
    }

    return state
  }

  protected _trackTag(params: { depthKey: string; state: RichTextState; tag: RichTextTag }): RichTextState {
    const { depthKey, state, tag } = params

    return { ...state, depths: this._advanceTrackedDepth({ depthKey, depths: state.depths, tag }) }
  }
}
