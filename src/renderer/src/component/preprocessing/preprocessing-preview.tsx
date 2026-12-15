import { Select, type SelectOption } from '#src/renderer/src/component/ui/select'
import { SettingsGroup } from '#src/renderer/src/component/ui/settings-group'
import { usePreprocessingStore } from '#src/renderer/src/store/preprocessing'
import { useSettingsStore } from '#src/renderer/src/store/settings'
import { languageCatalogSingleton } from '#src/shared/language/language-catalog'
import type { Lang, LanguageBinding } from '#src/shared/types'

const AUTO_LANG_OPTION: SelectOption<Lang> = { label: 'Auto-detect', value: 'auto' }
const TEXTAREA_CLASS_NAME =
  'px-3 py-2 text-sm rounded-lg border border-mid-gray/40 bg-mid-gray/10 focus:outline-none focus:ring-1 focus:ring-logo-primary resize-none'

export function PreprocessingPreview(): React.JSX.Element {
  const settings = useSettingsStore((state) => {
    return state.settings
  })
  const inputText = usePreprocessingStore((state) => {
    return state.inputText
  })
  const langCode = usePreprocessingStore((state) => {
    return state.langCode
  })
  const outputLangCode = usePreprocessingStore((state) => {
    return state.outputLangCode
  })
  const outputText = usePreprocessingStore((state) => {
    return state.outputText
  })
  const run = usePreprocessingStore((state) => {
    return state.run
  })
  const setInputText = usePreprocessingStore((state) => {
    return state.setInputText
  })
  const setLangCode = usePreprocessingStore((state) => {
    return state.setLangCode
  })

  if (settings === null) {
    return <></>
  }

  const langOptions = getLangOptions({ bindings: settings.languageBindings })
  const formattedFor = getFormattedForCaption({ outputLangCode })
  const isInputBlank = inputText.trim().length === 0

  return (
    <SettingsGroup title="Preview" description="Runs the enabled steps above on this text, without speaking.">
      <div className="px-4 py-3 flex flex-col gap-4">
        <label className="flex flex-col gap-1.5">
          <span className="text-xs text-text/55">Language</span>
          <Select value={langCode} options={langOptions} onChange={setLangCode} />
        </label>

        <label className="flex flex-col gap-1.5">
          <span className="text-xs text-text/55">Text</span>
          <textarea
            value={inputText}
            onChange={(event) => {
              setInputText(event.target.value)
            }}
            rows={4}
            className={TEXTAREA_CLASS_NAME}
          />
        </label>

        <div>
          <button
            type="button"
            disabled={isInputBlank}
            onClick={() => {
              void run()
            }}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-sm font-medium rounded-lg bg-logo-primary text-logo-stroke disabled:opacity-50"
          >
            Test text cleanup
          </button>
        </div>

        <label className="flex flex-col gap-1.5">
          <span className="text-xs text-text/55">Result</span>
          <textarea value={outputText} readOnly rows={4} className={`${TEXTAREA_CLASS_NAME} read-only:bg-mid-gray/5`} />
          {formattedFor !== null && <span className="text-xs text-text/55">{formattedFor}</span>}
        </label>
      </div>
    </SettingsGroup>
  )
}

function getLangOptions(params: { bindings: LanguageBinding[] }): SelectOption<Lang>[] {
  const { bindings } = params
  const bindingOptions = bindings.map((binding): SelectOption<Lang> => {
    return {
      label: languageCatalogSingleton().getDisplayName({ code: binding.langCode }),
      value: binding.langCode,
    }
  })

  return [AUTO_LANG_OPTION, ...bindingOptions]
}

function getFormattedForCaption(params: { outputLangCode: string | null }): string | null {
  const { outputLangCode } = params
  if (outputLangCode === null) {
    return null
  }

  return `Formatted for ${languageCatalogSingleton().getDisplayName({ code: outputLangCode })}`
}
