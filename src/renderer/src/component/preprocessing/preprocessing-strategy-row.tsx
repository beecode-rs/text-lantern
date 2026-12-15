import { Row } from '#src/renderer/src/component/ui/row'
import { Toggle } from '#src/renderer/src/component/ui/toggle'
import type { TextPreprocessingStrategyDefinition } from '#src/shared/text-preprocessing/text-preprocessing-strategy-catalog'
import { type TextPreprocessing, type TextPreprocessingPatch, TextPreprocessingStrategy } from '#src/shared/types'

export function PreprocessingStrategyRow(props: {
  definition: TextPreprocessingStrategyDefinition
  index: number
  isDisabled: boolean
  onChange: (patch: TextPreprocessingPatch) => void
  textPreprocessing: TextPreprocessing
}): React.JSX.Element {
  const { definition, index, isDisabled, onChange, textPreprocessing } = props
  const { description, id, label } = definition

  return (
    <Row title={`${String(index + 1)}. ${label}`} description={description}>
      <div className="flex items-center gap-2">
        {id === TextPreprocessingStrategy.CAP_CHARACTERS && (
          <>
            <span className="text-xs text-text/55">Max characters</span>
            <input
              type="number"
              min={0}
              value={textPreprocessing.maxChars}
              disabled={isDisabled}
              aria-label="Maximum characters (0 = unlimited)"
              title="Maximum characters (0 = unlimited)"
              onChange={(event) => {
                onChange({ maxChars: Number(event.target.value) || 0 })
              }}
              className="w-20 px-2 py-1 text-sm rounded-lg border border-mid-gray/40 bg-mid-gray/10 text-right disabled:cursor-not-allowed"
            />
          </>
        )}
        {id === TextPreprocessingStrategy.SHORTEN_LONG_PATHS && (
          <>
            <span className="text-xs text-text/55">Parts to keep</span>
            <input
              type="number"
              min={1}
              value={textPreprocessing.longPathSegmentKeepCount}
              disabled={isDisabled}
              aria-label="Parts to keep"
              onChange={(event) => {
                onChange({ longPathSegmentKeepCount: Math.max(1, Number(event.target.value) || 1) })
              }}
              className="w-20 px-2 py-1 text-sm rounded-lg border border-mid-gray/40 bg-mid-gray/10 text-right disabled:cursor-not-allowed"
            />
          </>
        )}
        <Toggle
          checked={textPreprocessing.isEnabledByStrategy[id]}
          disabled={isDisabled}
          onChange={(isEnabled) => {
            onChange({ isEnabledByStrategy: { [id]: isEnabled } })
          }}
          ariaLabel={label}
        />
      </div>
    </Row>
  )
}
