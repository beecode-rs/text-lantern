// Supplements: no service.contract.yaml exists for this module on purpose.
// Covers: TextPreprocessorService, which runs the switched-on strategies in catalog order in two rounds: every step
// that does not depend on the reading language, then the language-dependent one once the voice is known. With the
// default switches the first round reproduces what the old TextService.cleanText produced, except that dotted numbers
// now survive "Remove URLs" and a line that ends a heading, paragraph or list item gains a period. This is a Vitest
// fallback because contract yaml cannot load this subject: the service imports the strategy catalog and the strategy
// classes, which use the enum from `#src/shared/types` at runtime, which the contract runner cannot resolve outside
// Vite's pipeline. The defaults are read from the real constants, so `electron` is mocked the way
// tts-service.test.ts does it.
import { describe, expect, it, vi } from 'vitest'

import { BracketType, type TextPreprocessing, TextPreprocessingStrategy } from '#src/shared/types'

vi.mock('electron', () => ({
  app: {
    getAppPath: vi.fn((): string => '/tmp/text-lantern-test'),
    getPath: vi.fn((): string => '/tmp/text-lantern-test'),
    isPackaged: false,
  },
}))

const { TextPreprocessorService } = await import('#src/main/business/component/text-preprocessor/service')
const { textPreprocessingStrategyCatalog } =
  await import('#src/shared/text-preprocessing/text-preprocessing-strategy-catalog')
const { constant } = await import('#src/main/util/constants')

const ENGLISH =
  'Today is a fine day and the sun is shining over the city. I like to read books in the quiet of the morning.'
const SERBIAN_CYRILLIC =
  'Данас је леп дан и сунце сија над Београдом. Волим да читам књиге уз кафу ујутру и вечери, када је тихо.'

const service = new TextPreprocessorService()

const createPreprocessing = (overrides: Partial<TextPreprocessing> = {}): TextPreprocessing => {
  const defaults = constant().settings.defaultSettings.textPreprocessing

  return {
    ...defaults,
    isEnabledByStrategy: { ...defaults.isEnabledByStrategy },
    ...overrides,
  }
}

const createPreprocessingWithOnly = (ids: TextPreprocessingStrategy[]): TextPreprocessing => {
  const preprocessing = createPreprocessing()
  textPreprocessingStrategyCatalog.list().forEach((definition) => {
    preprocessing.isEnabledByStrategy[definition.id] = ids.includes(definition.id)
  })

  return preprocessing
}

const createPreprocessingWithNumberFormatting = (): TextPreprocessing => {
  const preprocessing = createPreprocessing()
  preprocessing.isEnabledByStrategy[TextPreprocessingStrategy.FORMAT_NUMBERS] = true

  return preprocessing
}

const before = (preprocessing: TextPreprocessing, text: string): string => {
  return service.processBeforeLanguageDetection({ preprocessing, text })
}

describe('TextPreprocessorService.processBeforeLanguageDetection', () => {
  it('returns the trimmed input and runs no strategy while preprocessing is off', () => {
    const preprocessing = createPreprocessing({ isEnabled: false })

    expect(before(preprocessing, '  Visit https://example.com now.  ')).toBe('Visit https://example.com now.')
  })

  it('skips a strategy that is switched off', () => {
    const preprocessing = createPreprocessing()
    preprocessing.isEnabledByStrategy[TextPreprocessingStrategy.STRIP_URL_PREFIXES] = false

    expect(before(preprocessing, 'Visit https://example.com now.')).toBe('Visit https://example.com now.')
  })

  it('leaves the gap a single strategy makes, because tidying is a strategy of its own', () => {
    const preprocessing = createPreprocessingWithOnly([TextPreprocessingStrategy.STRIP_EMAILS])

    expect(before(preprocessing, 'Write jane@example.com now.')).toBe('Write  now.')
  })

  it('closes the gap once Tidy whitespace runs too', () => {
    const preprocessing = createPreprocessingWithOnly([
      TextPreprocessingStrategy.STRIP_EMAILS,
      TextPreprocessingStrategy.TIDY_WHITESPACE,
    ])

    expect(before(preprocessing, 'Write jane@example.com now.')).toBe('Write now.')
  })

  it('keeps the space before the dots of a shortened path once Tidy whitespace runs too', () => {
    const preprocessing = createPreprocessingWithOnly([
      TextPreprocessingStrategy.SHORTEN_LONG_PATHS,
      TextPreprocessingStrategy.TIDY_WHITESPACE,
    ])

    expect(before(preprocessing, 'see /this/is/a/long/folder/path, then go')).toBe('see .../folder/path, then go')
  })

  it('removes the content of only the bracket types picked for Remove bracketed content', () => {
    const preprocessing = createPreprocessingWithOnly([TextPreprocessingStrategy.STRIP_BRACKET_CONTENT])
    preprocessing.strippedBracketTypes = [BracketType.SQUARE, BracketType.CURLY, BracketType.ANGLE]

    expect(before(preprocessing, 'a (b) [c] {d} <e>')).toBe('a (b)')
  })

  it('removes only the bracket characters picked for Remove bracket characters', () => {
    const preprocessing = createPreprocessingWithOnly([TextPreprocessingStrategy.DROP_BRACKET_CHARACTERS])
    preprocessing.droppedBracketTypes = [BracketType.SQUARE, BracketType.ANGLE]

    expect(before(preprocessing, 'a (b) [c] {d} <e>')).toBe('a (b) c {d} e')
  })

  it('runs the strategies in catalog order', () => {
    const preprocessing = createPreprocessingWithOnly([
      TextPreprocessingStrategy.STRIP_BRACKET_CONTENT,
      TextPreprocessingStrategy.UNWRAP_LINKS,
    ])

    expect(before(preprocessing, '[a](u) (b)')).toBe('a')
  })

  it.each<[string, string]>([
    ['  Visit https://example.com now.  ', 'Visit example.com now.'],
    ['First.', 'First.'],
    ['Second.', 'Second.'],
    ['Third.', 'Third.'],
    ['Hello.', 'Hello.'],
    ['Hello world', 'Hello world.'],
    ['   ', ''],
    ['  newly selected text  ', 'newly selected text.'],
    ['A long text that is still being spoken.', 'A long text that is still being spoken.'],
    ['Read [this](https://example.com) now.', 'Read this now.'],
    ['jane@example.com', ''],
    [ENGLISH, ENGLISH],
    [SERBIAN_CYRILLIC, SERBIAN_CYRILLIC],
  ])(
    'produces the output of the old TextService.cleanText for %j, plus the period at the end of a line',
    (text, expected) => {
      expect(before(createPreprocessing(), text)).toBe(expected)
    },
  )

  it.each<[string, string]>([
    ['Sold 15.000 items for 15,000.00.', 'Sold 15.000 items for 15,000.00.'],
    ['Pi is about 3.14 today.', 'Pi is about 3.14 today.'],
    ['v1.2.3 and 192.168.1.1', 'v1.2.3 and 192.168.1.1.'],
    ['3.14 is pi', '3.14 is pi.'],
    ['15.000 din\n20.000 din', '15.000 din\n20.000 din.'],
  ])('keeps the dotted numbers that the old cleaner removed, as in %j', (text, expected) => {
    expect(before(createPreprocessing(), text)).toBe(expected)
  })

  it.each<[string, string]>([
    [
      'Why choose us\n\nOur product is fast\n\n\u2022 First benefit\n\u2022 Second benefit',
      'Why choose us.\n\nOur product is fast.\n\nFirst benefit.\nSecond benefit.',
    ],
    [
      'Why choose us\nIntro without a period\n\u2022 First\n\u2022 Second',
      'Why choose us\nIntro without a period.\nFirst.\nSecond.',
    ],
    ['Steps:\n1. Open the app\n2. Press play', 'Steps:\nOpen the app.\nPress play.'],
    ['Wrapped line one that runs into\nthe next line', 'Wrapped line one that runs into\nthe next line.'],
  ])('reads a copied web page as separate sentences for %j', (text, expected) => {
    expect(before(createPreprocessing(), text)).toBe(expected)
  })

  it('leaves every line without a period while End lines with a period is off', () => {
    const preprocessing = createPreprocessing()
    preprocessing.isEnabledByStrategy[TextPreprocessingStrategy.TERMINATE_LINES] = false

    expect(before(preprocessing, 'Why choose us\n\n\u2022 First benefit')).toBe('Why choose us\n\nFirst benefit')
  })

  it('cuts to the character cap and marks the cut', () => {
    expect(before(createPreprocessing({ maxChars: 5 }), 'Hello world')).toBe('Hello …')
    expect(before(createPreprocessing({ maxChars: 4 }), 'Read [this](https://example.com) now.')).toBe('Read …')
  })

  it("trims before it measures, so '  Hello.  ' with a cap of 6 stays whole", () => {
    expect(before(createPreprocessing({ maxChars: 6 }), '  Hello.  ')).toBe('Hello.')
  })

  it('counts the period it adds at the end of a line', () => {
    expect(before(createPreprocessing({ maxChars: 5 }), '  Hello  ')).toBe('Hello …')
  })

  it('never cuts while the cap is 0', () => {
    const longText = 'word '.repeat(4000)

    expect(before(createPreprocessing({ maxChars: 0 }), longText)).toBe(`${longText.trim()}.`)
  })

  it('finishes an unclosed citation bracket in well under a second', () => {
    const unclosed = `[1 ${'see the notes below for more '.repeat(400)}`
    const startedAt = performance.now()
    const result = before(createPreprocessing({ maxChars: 0 }), unclosed)
    const elapsedMs = performance.now() - startedAt

    expect(result).toBe(`${unclosed.replace('[', '').trim()}.`)
    expect(elapsedMs).toBeLessThan(1000)
  })

  it('leaves numbers to the round after the voice is known', () => {
    expect(before(createPreprocessingWithNumberFormatting(), '15,000.00')).toBe('15,000.00.')
  })
})

describe('TextPreprocessorService.processAfterLanguageDetection', () => {
  it('returns the text unchanged while preprocessing is off', () => {
    const preprocessing = createPreprocessingWithNumberFormatting()
    preprocessing.isEnabled = false

    expect(service.processAfterLanguageDetection({ langCode: 'sr', preprocessing, text: '15,000.00' })).toBe(
      '15,000.00',
    )
  })

  it('returns the text unchanged while Format numbers is off', () => {
    expect(
      service.processAfterLanguageDetection({
        langCode: 'sr',
        preprocessing: createPreprocessing(),
        text: '15,000.00',
      }),
    ).toBe('15,000.00')
  })

  it('formats numbers for the language of the voice that reads', () => {
    const preprocessing = createPreprocessingWithNumberFormatting()

    expect(service.processAfterLanguageDetection({ langCode: 'sr', preprocessing, text: '15,000.00' })).toBe('15000,00')
    expect(service.processAfterLanguageDetection({ langCode: 'en', preprocessing, text: '15,000.00' })).toBe('15000.00')
    expect(service.processAfterLanguageDetection({ langCode: null, preprocessing, text: '15,000.00' })).toBe('15000.00')
  })

  it('runs no other strategy in this round', () => {
    const preprocessing = createPreprocessingWithNumberFormatting()

    expect(service.processAfterLanguageDetection({ langCode: 'sr', preprocessing, text: '<b>15,000.00</b>  ' })).toBe(
      '<b>15000,00</b>  ',
    )
  })
})
