import { BracketType } from '#src/shared/types'

export type BracketPair = {
  close: string
  open: string
}

type BracketTypeDefinition = BracketPair & {
  label: string
}

const DEFINITIONS: Record<BracketType, BracketTypeDefinition> = {
  [BracketType.ANGLE]: { close: '>', label: 'Angle', open: '<' },
  [BracketType.CURLY]: { close: '}', label: 'Curly', open: '{' },
  [BracketType.ROUND]: { close: ')', label: 'Round', open: '(' },
  [BracketType.SQUARE]: { close: ']', label: 'Square', open: '[' },
}

export const bracketTypeCatalog = {
  list(): readonly BracketType[] {
    return Object.values(BracketType)
  },

  toBracketPairs(params: { bracketTypes: readonly BracketType[] }): readonly BracketPair[] {
    const { bracketTypes } = params

    return bracketTypes.map((bracketType) => {
      const { close, open } = DEFINITIONS[bracketType]

      return { close, open }
    })
  },

  toDefinition(params: { bracketType: BracketType }): BracketTypeDefinition {
    const { bracketType } = params

    return DEFINITIONS[bracketType]
  },
}
