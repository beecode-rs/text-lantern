// Supplements: no text-service.contract.yaml exists for this module on purpose.
// Covers: the text cleaner, with the focus on citation markers. They must be stripped in their usual shapes, and a
// bracket that merely starts like one must be left alone quickly: the earlier pattern could split a run of letters
// after an unclosed `[` and a digit in exponentially many ways, which froze the main process on such a selection.
// This is a Vitest fallback because contract yaml cannot express the module's many small regex steps side by side.
import { describe, expect, it } from 'vitest'

import { TextService } from '#src/main/business/service/text-service'

const clean = (input: string): string => {
  return new TextService().cleanText({ input })
}

describe('TextService.cleanText citations', () => {
  it('strips citation markers in their usual shapes', () => {
    expect(clean('One source says so [1].')).toBe('One source says so.')
    expect(clean('As shown in [12, p. 3] and [3\u20135] too.')).toBe('As shown in and too.')
    expect(clean('Agreed [1, 2][7].')).toBe('Agreed.')
    expect(clean('Doubtful [citation needed] indeed.')).toBe('Doubtful indeed.')
  })

  it('leaves brackets that do not start with a citation number to the bracket step', () => {
    expect(clean('A [note] and [hello 1] stay.')).toBe('A note and hello 1 stay.')
  })

  it('collapses the whitespace a removed citation leaves behind', () => {
    expect(clean('See [4] here.')).toBe('See here.')
  })

  it('leaves an unclosed bracket alone, however long the text after it is', () => {
    const unclosed = `[1 ${'see the notes below for more '.repeat(400)}`

    expect(clean(unclosed)).toBe(unclosed.replace('[', '').trim())
  })
})
