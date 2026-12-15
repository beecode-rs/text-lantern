import { PreprocessingStrategyInfo } from '#src/renderer/src/component/preprocessing/preprocessing-strategy-info'
import { BracketTypePicker } from '#src/renderer/src/component/ui/bracket-type-picker'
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
    <Row
      title={`${String(index + 1)}. ${label}`}
      description={description}
      titleAccessory={<PreprocessingStrategyInfo definition={definition} />}
    >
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
        {id === TextPreprocessingStrategy.STRIP_IMAGES && (
          <>
            <span className="text-xs text-text/55">Keep alt text</span>
            <Toggle
              checked={textPreprocessing.shouldKeepImageAltText}
              disabled={isDisabled}
              onChange={(shouldKeepImageAltText) => {
                onChange({ shouldKeepImageAltText })
              }}
              ariaLabel="Keep alt text"
            />
            <span aria-hidden className="mx-1 h-6 w-px bg-mid-gray/30" />
          </>
        )}
        {id === TextPreprocessingStrategy.STRIP_BRACKET_CONTENT && (
          <>
            <span className="text-xs text-text/55">Brackets</span>
            <BracketTypePicker
              isDisabled={isDisabled}
              selectedTypes={textPreprocessing.strippedBracketTypes}
              onChange={(strippedBracketTypes) => {
                onChange({ strippedBracketTypes })
              }}
            />
            <span aria-hidden className="mx-1 h-6 w-px bg-mid-gray/30" />
          </>
        )}
        {id === TextPreprocessingStrategy.DROP_BRACKET_CHARACTERS && (
          <>
            <span className="text-xs text-text/55">Brackets</span>
            <BracketTypePicker
              isDisabled={isDisabled}
              selectedTypes={textPreprocessing.droppedBracketTypes}
              onChange={(droppedBracketTypes) => {
                onChange({ droppedBracketTypes })
              }}
            />
            <span aria-hidden className="mx-1 h-6 w-px bg-mid-gray/30" />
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
