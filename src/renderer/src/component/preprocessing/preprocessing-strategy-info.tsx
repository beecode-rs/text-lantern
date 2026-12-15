import { InfoPopover } from '#src/renderer/src/component/ui/info-popover'
import type { TextPreprocessingStrategyDefinition } from '#src/shared/text-preprocessing/text-preprocessing-strategy-catalog'

const EXAMPLE_CLASS_NAME =
  'selectable flex-1 rounded-md bg-mid-gray/10 px-2 py-1.5 font-mono leading-snug break-words whitespace-pre-wrap'

export function PreprocessingStrategyInfo(props: {
  definition: TextPreprocessingStrategyDefinition
}): React.JSX.Element {
  const { definition } = props
  const { example, explanation, label } = definition

  return (
    <InfoPopover ariaLabel={`How ${label} works`}>
      <div className="flex flex-col gap-2">
        <p>{explanation}</p>
        <div className="grid grid-cols-2 gap-2">
          <div className="flex flex-col gap-1">
            <span className="text-text/55">Before</span>
            <pre className={`${EXAMPLE_CLASS_NAME} text-text/70`}>{example.before}</pre>
          </div>
          <div className="flex flex-col gap-1">
            <span className="text-text/55">After</span>
            <pre className={`${EXAMPLE_CLASS_NAME} text-text`}>{example.after}</pre>
          </div>
        </div>
        <p className="text-text/55">Only this step is applied to the example.</p>
      </div>
    </InfoPopover>
  )
}
