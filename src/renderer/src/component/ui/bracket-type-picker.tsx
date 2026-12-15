import { bracketTypeCatalog } from '#src/shared/text-preprocessing/bracket-type-catalog'
import { BracketType } from '#src/shared/types'

type BracketTypeOption = {
  bracketType: BracketType
  label: string
  symbol: string
}

const BRACKET_TYPE_OPTIONS: readonly BracketTypeOption[] = bracketTypeCatalog.list().map((bracketType) => {
  const { close, label, open } = bracketTypeCatalog.toDefinition({ bracketType })

  return { bracketType, label, symbol: `${open} ${close}` }
})

const BUTTON_CLASS_NAME =
  'px-2 py-1 font-mono text-sm rounded-lg border border-mid-gray/40 bg-mid-gray/10 text-text/70 transition-colors aria-pressed:border-transparent aria-pressed:bg-logo-primary aria-pressed:text-logo-stroke disabled:opacity-50 disabled:cursor-not-allowed'

export function BracketTypePicker(props: {
  isDisabled: boolean
  onChange: (bracketTypes: BracketType[]) => void
  selectedTypes: readonly BracketType[]
}): React.JSX.Element {
  const { isDisabled, onChange, selectedTypes } = props

  return (
    <div className="flex items-center gap-1" role="group" aria-label="Bracket types">
      {BRACKET_TYPE_OPTIONS.map((option) => {
        const { bracketType, label, symbol } = option
        const isSelected = selectedTypes.includes(bracketType)

        return (
          <button
            key={bracketType}
            type="button"
            aria-pressed={isSelected}
            aria-label={`${label} brackets`}
            title={`${label} brackets`}
            disabled={isDisabled}
            onClick={() => {
              if (isSelected) {
                onChange(
                  selectedTypes.filter((type) => {
                    return type !== bracketType
                  }),
                )

                return
              }

              onChange([...selectedTypes, bracketType])
            }}
            className={BUTTON_CLASS_NAME}
          >
            {symbol}
          </button>
        )
      })}
    </div>
  )
}
