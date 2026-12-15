import { TextPreprocessingStrategy } from '#src/shared/types'

export interface TextPreprocessingStrategyDefinition {
  description: string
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
        id: TextPreprocessingStrategy.SPEAK_TAGS,
        isLanguageDependent: false,
        label: 'Speak tags',
      },
      {
        description: 'Removes fenced code blocks.',
        id: TextPreprocessingStrategy.STRIP_CODE_BLOCKS,
        isLanguageDependent: false,
        label: 'Remove code blocks',
      },
      {
        description: 'Removes `inline code`.',
        id: TextPreprocessingStrategy.STRIP_INLINE_CODE,
        isLanguageDependent: false,
        label: 'Remove inline code',
      },
      {
        description: 'Removes Markdown images.',
        id: TextPreprocessingStrategy.STRIP_IMAGES,
        isLanguageDependent: false,
        label: 'Remove images',
      },
      {
        description: 'Turns [text](url) into text.',
        id: TextPreprocessingStrategy.UNWRAP_LINKS,
        isLanguageDependent: false,
        label: 'Keep link text',
      },
      {
        description: 'Removes HTML and XML tags.',
        id: TextPreprocessingStrategy.STRIP_TAGS,
        isLanguageDependent: false,
        label: 'Remove tags',
      },
      {
        description: 'Removes e-mail addresses.',
        id: TextPreprocessingStrategy.STRIP_EMAILS,
        isLanguageDependent: false,
        label: 'Remove e-mail addresses',
      },
      {
        description: 'Removes web addresses and bare domains.',
        id: TextPreprocessingStrategy.STRIP_URLS,
        isLanguageDependent: false,
        label: 'Remove URLs',
      },
      {
        description: 'Removes citations such as [1] or [citation needed].',
        id: TextPreprocessingStrategy.STRIP_CITATIONS,
        isLanguageDependent: false,
        label: 'Remove citations',
      },
      {
        description:
          'Ends a heading, paragraph or list item that has no closing punctuation with a period, so the voice pauses before the next one.',
        id: TextPreprocessingStrategy.TERMINATE_LINES,
        isLanguageDependent: false,
        label: 'End lines with a period',
      },
      {
        description: 'Removes bullets, numbering, headings and quote markers.',
        id: TextPreprocessingStrategy.STRIP_LIST_MARKERS,
        isLanguageDependent: false,
        label: 'Remove list markers',
      },
      {
        description: 'Deletes the text inside ( ), [ ] and { } entirely.',
        id: TextPreprocessingStrategy.STRIP_BRACKET_CONTENT,
        isLanguageDependent: false,
        label: 'Remove bracketed content',
      },
      {
        description: 'Removes ( ), [ ] and { } but keeps the text inside.',
        id: TextPreprocessingStrategy.DROP_BRACKET_CHARACTERS,
        isLanguageDependent: false,
        label: 'Remove bracket characters',
      },
      {
        description: 'Replaces * _ ~ | > # with a space.',
        id: TextPreprocessingStrategy.STRIP_DECORATIONS,
        isLanguageDependent: false,
        label: 'Remove Markdown decorations',
      },
      {
        description: 'Shortens /this/is/a/long/folder/path to .../folder/path.',
        id: TextPreprocessingStrategy.SHORTEN_LONG_PATHS,
        isLanguageDependent: false,
        label: 'Shorten long paths',
      },
      {
        description: 'Turns someStrangeText into some Strange Text.',
        id: TextPreprocessingStrategy.SPLIT_CAMEL_CASE,
        isLanguageDependent: false,
        label: 'Split camelCase',
      },
      {
        description: 'Collapses spaces, fixes space before punctuation and tidies blank lines.',
        id: TextPreprocessingStrategy.TIDY_WHITESPACE,
        isLanguageDependent: false,
        label: 'Tidy whitespace',
      },
      {
        description: 'Cuts the text to a maximum number of characters.',
        id: TextPreprocessingStrategy.CAP_CHARACTERS,
        isLanguageDependent: false,
        label: 'Character cap',
      },
      {
        description: 'Writes numbers the way the reading voice expects, such as 15.000 as 15000.',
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
