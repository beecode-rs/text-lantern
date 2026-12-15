import { PreprocessingStrategyRow } from '#src/renderer/src/component/preprocessing/preprocessing-strategy-row'
import { SettingsGroup } from '#src/renderer/src/component/ui/settings-group'
import { useSettingsStore } from '#src/renderer/src/store/settings'
import { textPreprocessingStrategyCatalog } from '#src/shared/text-preprocessing/text-preprocessing-strategy-catalog'

export function PreprocessingStrategyList(): React.JSX.Element {
  const settings = useSettingsStore((state) => {
    return state.settings
  })
  const updateTextPreprocessing = useSettingsStore((state) => {
    return state.updateTextPreprocessing
  })

  if (settings === null) {
    return <></>
  }

  const { textPreprocessing } = settings

  return (
    <SettingsGroup title="Steps" description="Listed in the order they run.">
      {textPreprocessingStrategyCatalog.list().map((definition, index) => {
        return (
          <PreprocessingStrategyRow
            key={definition.id}
            definition={definition}
            index={index}
            isDisabled={!textPreprocessing.isEnabled}
            textPreprocessing={textPreprocessing}
            onChange={(patch) => {
              void updateTextPreprocessing(patch)
            }}
          />
        )
      })}
    </SettingsGroup>
  )
}
