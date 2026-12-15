// Supplements: no bracket-type-catalog.contract.yaml exists for this module on purpose.
// Covers: the order in which the bracket types are listed and applied, and the pair of characters and the label each
// one maps to. This is a Vitest fallback because contract yaml cannot load this subject: the module uses the enum from
// `#src/shared/types` at runtime, which the contract runner cannot resolve outside Vite's pipeline.
import { describe, expect, it } from 'vitest'

import { bracketTypeCatalog } from '#src/shared/text-preprocessing/bracket-type-catalog'
import { BracketType } from '#src/shared/types'

describe('bracketTypeCatalog', () => {
  it('lists the bracket types in the order the steps apply them', () => {
    expect(bracketTypeCatalog.list()).toEqual([
      BracketType.ROUND,
      BracketType.SQUARE,
      BracketType.CURLY,
      BracketType.ANGLE,
    ])
  })

  it('gives each bracket type its pair of characters and its label', () => {
    expect(bracketTypeCatalog.toDefinition({ bracketType: BracketType.ROUND })).toEqual({
      close: ')',
      label: 'Round',
      open: '(',
    })
    expect(bracketTypeCatalog.toDefinition({ bracketType: BracketType.SQUARE })).toEqual({
      close: ']',
      label: 'Square',
      open: '[',
    })
    expect(bracketTypeCatalog.toDefinition({ bracketType: BracketType.CURLY })).toEqual({
      close: '}',
      label: 'Curly',
      open: '{',
    })
    expect(bracketTypeCatalog.toDefinition({ bracketType: BracketType.ANGLE })).toEqual({
      close: '>',
      label: 'Angle',
      open: '<',
    })
  })

  it('turns a selection into its bracket pairs in the order given', () => {
    expect(bracketTypeCatalog.toBracketPairs({ bracketTypes: [BracketType.ANGLE, BracketType.ROUND] })).toEqual([
      { close: '>', open: '<' },
      { close: ')', open: '(' },
    ])
    expect(bracketTypeCatalog.toBracketPairs({ bracketTypes: [] })).toEqual([])
  })
})
