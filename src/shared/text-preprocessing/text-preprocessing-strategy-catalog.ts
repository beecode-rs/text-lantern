import { TextPreprocessingStrategy } from '#src/shared/types'

export interface TextPreprocessingStrategyDefinition {
  description: string
  example: { after: string; before: string }
  explanation: string
  id: TextPreprocessingStrategy
  isLanguageDependent: boolean
  label: string
}

export class TextPreprocessingStrategyCatalog {
  protected readonly _definitions: readonly TextPreprocessingStrategyDefinition[]

  constructor() {
    this._definitions = [
      {
        description: 'Reads a tag such as <some-tag> as "tag some-tag", dropping its attributes.',
        example: { after: 'Line one tag br Line two', before: 'Line one<br/>Line two' },
        explanation:
          'Each tag is read as the word "tag" followed by its name, so you hear that the text had markup. Attributes are dropped.',
        id: TextPreprocessingStrategy.SPEAK_TAGS,
        isLanguageDependent: false,
        label: 'Speak tags',
      },
      {
        description: 'Removes fenced code blocks.',
        example: {
          after: 'Run this:\n\nThen restart.',
          before: 'Run this:\n```\nnpm install\n```\nThen restart.',
        },
        explanation:
          'A fenced block, from the opening three backticks to the closing three, is deleted as a whole. Spoken code is mostly noise.',
        id: TextPreprocessingStrategy.STRIP_CODE_BLOCKS,
        isLanguageDependent: false,
        label: 'Remove code blocks',
      },
      {
        description: 'Removes `inline code`.',
        example: { after: 'Call  to load the profile.', before: 'Call `getUser()` to load the profile.' },
        explanation: 'Text between single backticks is deleted. The gap it leaves is closed later by Tidy whitespace.',
        id: TextPreprocessingStrategy.STRIP_INLINE_CODE,
        isLanguageDependent: false,
        label: 'Remove inline code',
      },
      {
        description: 'Removes Markdown image links, keeping or dropping the alt text.',
        example: { after: 'The chart shows the trend', before: 'The ![chart](chart.png) shows the trend' },
        explanation:
          'The exclamation mark, the brackets and the image link of a Markdown image are deleted. With Keep alt text on, the words in the square brackets are read; with it off, they are deleted too.',
        id: TextPreprocessingStrategy.STRIP_IMAGES,
        isLanguageDependent: false,
        label: 'Remove images',
      },
      {
        description: 'Turns [text](url) into text.',
        example: {
          after: 'See the docs for more',
          before: 'See the [docs](https://example.com/docs) for more',
        },
        explanation:
          'A Markdown link keeps its visible text and loses the address in parentheses. The voice reads the words, not the URL.',
        id: TextPreprocessingStrategy.UNWRAP_LINKS,
        isLanguageDependent: false,
        label: 'Keep link text',
      },
      {
        description: 'Removes HTML and XML tags.',
        example: { after: 'Hello world', before: '<p>Hello <b>world</b></p>' },
        explanation:
          'Everything from an opening < to the next > is deleted, attributes included. Only the text between the tags is kept.',
        id: TextPreprocessingStrategy.STRIP_TAGS,
        isLanguageDependent: false,
        label: 'Remove tags',
      },
      {
        description: 'Removes e-mail addresses.',
        example: { after: 'Write to  for details', before: 'Write to jane@example.com for details' },
        explanation: 'An e-mail address is deleted. Read aloud, it is a long string of letters, dots and "at".',
        id: TextPreprocessingStrategy.STRIP_EMAILS,
        isLanguageDependent: false,
        label: 'Remove e-mail addresses',
      },
      {
        description: 'Removes prefixes such as https:// and keeps the rest of the address.',
        example: { after: 'Visit example.com/docs for details', before: 'Visit https://example.com/docs for details' },
        explanation:
          'Only the prefix is removed: http, https, ftp, ftps, sftp, ssh, git, ws, wss and file, each followed by ://. The domain and the path are kept and read.',
        id: TextPreprocessingStrategy.STRIP_URL_PREFIXES,
        isLanguageDependent: false,
        label: 'Remove URL prefixes',
      },
      {
        description: 'Removes citations such as [1] or [citation needed].',
        example: { after: 'Paris is the capital  of France.', before: 'Paris is the capital [1] of France.' },
        explanation:
          'Reference markers such as [1], [12, p. 3] or [citation needed] are deleted, which cleans up text copied from an encyclopedia.',
        id: TextPreprocessingStrategy.STRIP_CITATIONS,
        isLanguageDependent: false,
        label: 'Remove citations',
      },
      {
        description:
          'Ends a heading, paragraph or list item that has no closing punctuation with a period, so the voice pauses before the next one.',
        example: {
          after: '- Buy milk.\n- Call mom.\n- Book a flight.',
          before: '- Buy milk\n- Call mom\n- Book a flight',
        },
        explanation:
          'A heading, paragraph or list item that lacks closing punctuation gets a period. A voice pauses at a period, while a line break alone gives little or no pause.',
        id: TextPreprocessingStrategy.TERMINATE_LINES,
        isLanguageDependent: false,
        label: 'End lines with a period',
      },
      {
        description: 'Removes bullets, numbering, headings and quote markers.',
        example: {
          after: 'Packing list\n\nMilk\nBread\nCheese',
          before: '# Packing list\n\n- Milk\n- Bread\n2. Cheese',
        },
        explanation:
          'The bullet, number, heading hash or quote mark at the start of a line is removed. The words stay, one item per line.',
        id: TextPreprocessingStrategy.STRIP_LIST_MARKERS,
        isLanguageDependent: false,
        label: 'Remove list markers',
      },
      {
        description: 'Deletes the text inside the selected brackets, out of ( ), [ ], { } and < >.',
        example: {
          after: 'He said "Bonjour"  and smiled.',
          before: 'He said "Bonjour" (meaning hello) and smiled.',
        },
        explanation:
          'The brackets and everything inside them are deleted, for each bracket type picked with the Brackets buttons: round, square, curly or angle. Handy for dropping asides and translations.',
        id: TextPreprocessingStrategy.STRIP_BRACKET_CONTENT,
        isLanguageDependent: false,
        label: 'Remove bracketed content',
      },
      {
        description: 'Removes the selected brackets out of ( ), [ ], { } and < >, but keeps the text inside.',
        example: { after: 'A note stays and is read here', before: 'A [note] stays (and is read) here' },
        explanation:
          'Only the bracket symbols are removed, for each bracket type picked with the Brackets buttons: round, square, curly or angle. The text inside stays and is read normally.',
        id: TextPreprocessingStrategy.DROP_BRACKET_CHARACTERS,
        isLanguageDependent: false,
        label: 'Remove bracket characters',
      },
      {
        description: 'Replaces * _ ~ | > # with a space.',
        example: { after: 'old  and  new', before: '~old~ and *new*' },
        explanation:
          'Each Markdown symbol for bold, italic, strike-through, tables, quotes and headings is replaced by a space. The words stay, and Tidy whitespace later removes the extra spaces.',
        id: TextPreprocessingStrategy.STRIP_DECORATIONS,
        isLanguageDependent: false,
        label: 'Remove Markdown decorations',
      },
      {
        description: 'Shortens /this/is/a/long/folder/path to .../folder/path.',
        example: {
          after: '.../main/index.ts',
          before: '/Users/milos/Documents/projects/reader/src/main/index.ts',
        },
        explanation:
          'A path with more parts than Parts to keep is shortened to its last parts, so the voice reads the file name instead of the whole route. The example has Parts to keep set to 2.',
        id: TextPreprocessingStrategy.SHORTEN_LONG_PATHS,
        isLanguageDependent: false,
        label: 'Shorten long paths',
      },
      {
        description: 'Turns someStrangeText into some Strange Text.',
        example: { after: 'XML Http Request', before: 'XMLHttpRequest' },
        explanation:
          'A capital letter inside a word starts a new word, and the last capital of an abbreviation does too. Names copied from code are then read as words.',
        id: TextPreprocessingStrategy.SPLIT_CAMEL_CASE,
        isLanguageDependent: false,
        label: 'Split camelCase',
      },
      {
        description: 'Collapses spaces, fixes space before punctuation and tidies blank lines.',
        example: {
          after: 'Hello world,\n\nhow are you?',
          before: 'Hello   world ,\n\n\n\nhow are   you?',
        },
        explanation:
          'Runs of spaces and tabs become one space, a space before a punctuation mark is removed, and extra blank lines are reduced to one. The space before three dots is kept, so the dots of a shortened path stay apart from the word before.',
        id: TextPreprocessingStrategy.TIDY_WHITESPACE,
        isLanguageDependent: false,
        label: 'Tidy whitespace',
      },
      {
        description: 'Cuts the text to a maximum number of characters.',
        example: { after: 'Peter Piper picked a …', before: 'Peter Piper picked a peck of pickled peppers' },
        explanation:
          'Text longer than Max characters is cut off and ends with an ellipsis, which bounds how long one reading can be. The example has Max characters set to 20.',
        id: TextPreprocessingStrategy.CAP_CHARACTERS,
        isLanguageDependent: false,
        label: 'Character cap',
      },
      {
        description: 'Writes numbers the way the reading voice expects, such as 15.000 as 15000.',
        example: { after: 'Sold 15000 items.', before: 'Sold 15.000 items.' },
        explanation:
          'Thousands separators are removed, so 15.000 is read as fifteen thousand rather than fifteen point zero zero zero. The decimal separator follows the language of the voice.',
        id: TextPreprocessingStrategy.FORMAT_NUMBERS,
        isLanguageDependent: true,
        label: 'Format numbers',
      },
    ]
  }

  list(): readonly TextPreprocessingStrategyDefinition[] {
    return this._definitions
  }
}

export const textPreprocessingStrategyCatalog = new TextPreprocessingStrategyCatalog()
