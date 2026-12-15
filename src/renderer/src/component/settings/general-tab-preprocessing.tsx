import { PreprocessingPreview } from '#src/renderer/src/component/preprocessing/preprocessing-preview'
import { PreprocessingStrategyList } from '#src/renderer/src/component/preprocessing/preprocessing-strategy-list'
import { Row } from '#src/renderer/src/component/ui/row'
import { SettingsGroup } from '#src/renderer/src/component/ui/settings-group'
import { Toggle } from '#src/renderer/src/component/ui/toggle'
import { useSettingsStore } from '#src/renderer/src/store/settings'

export function GeneralTabPreprocessing(): React.JSX.Element {
  const settings = useSettingsStore((state) => {
    return state.settings
  })
  const updateTextPreprocessing = useSettingsStore((state) => {
    return state.updateTextPreprocessing
  })

  if (settings === null) {
    return <></>
  }

  return (
    <>
      <SettingsGroup
        title="Master switch"
        description="Runs on the selected text right before it is read, in this order."
      >
        <Row
          title="Preprocess text before reading"
          description="Off: the selection is read exactly as copied. The switches below are kept."
        >
          <Toggle
            checked={settings.textPreprocessing.isEnabled}
            onChange={(isEnabled) => {
              void updateTextPreprocessing({ isEnabled })
            }}
            ariaLabel="Preprocess text before reading"
          />
        </Row>
      </SettingsGroup>

      <PreprocessingStrategyList />

      <PreprocessingPreview />
    </>
  )
}
