import { PreprocessingPreview } from '#src/renderer/src/component/preprocessing/preprocessing-preview'
import { PreprocessingStrategyList } from '#src/renderer/src/component/preprocessing/preprocessing-strategy-list'
import { Row } from '#src/renderer/src/component/ui/row'
import { SettingsGroup } from '#src/renderer/src/component/ui/settings-group'
import { SettingsPage } from '#src/renderer/src/component/ui/settings-page'
import { Toggle } from '#src/renderer/src/component/ui/toggle'
import { useSettingsStore } from '#src/renderer/src/store/settings'

export function PreprocessingSettings(): React.JSX.Element {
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
    <SettingsPage>
      <header>
        <h1 className="text-xl font-semibold">Preprocessing</h1>
        <p className="text-sm text-text/55 mt-1">Runs on the selected text right before it is read, in this order.</p>
      </header>

      <SettingsGroup title="Master switch">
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
    </SettingsPage>
  )
}
