export interface MacOsLanguageOption {
  code: string
  label: string
  voiceCount: number
}

export function MacOsLanguagePicker({
  languages,
  selectedCodes,
  onSelectAll,
  onSelectNone,
  onToggle,
}: {
  languages: MacOsLanguageOption[]
  selectedCodes: string[]
  onSelectAll: () => void
  onSelectNone: () => void
  onToggle: (code: string) => void
}): React.JSX.Element {
  const isEveryLanguageSelected = selectedCodes.length === languages.length
  const isNoLanguageSelected = selectedCodes.length === 0
  const actionClassName =
    'px-2.5 py-1 text-xs font-medium rounded-lg border border-mid-gray/40 text-text/80 hover:bg-mid-gray/15 transition-colors disabled:opacity-50'

  return (
    <section className="rounded-xl border border-mid-gray/30 bg-mid-gray/5 overflow-hidden">
      <div className="flex items-center justify-between gap-3 px-4 py-2.5 border-b border-mid-gray/15">
        <div className="min-w-0">
          <h2 className="text-sm font-semibold">Supported languages</h2>
          <p className="text-xs text-text/55 mt-0.5">Only voices in the checked languages are offered in the app.</p>
        </div>
        <div className="flex shrink-0 items-center gap-1.5">
          <button type="button" onClick={onSelectAll} disabled={isEveryLanguageSelected} className={actionClassName}>
            All languages
          </button>
          <button type="button" onClick={onSelectNone} disabled={isNoLanguageSelected} className={actionClassName}>
            No languages
          </button>
        </div>
      </div>
      <div className="grid grid-cols-2 sm:grid-cols-3 gap-x-4 gap-y-1.5 px-4 py-3 max-h-56 overflow-y-auto">
        {languages.map((language) => {
          const isSelected = selectedCodes.includes(language.code)

          return (
            <label key={language.code} className="flex items-center gap-2 text-sm cursor-pointer">
              <input
                type="checkbox"
                checked={isSelected}
                onChange={() => {
                  onToggle(language.code)
                }}
                className="h-3.5 w-3.5 shrink-0 accent-logo-primary"
              />
              <span className="truncate">{language.label}</span>
              <span className="ml-auto text-xs text-text/45 shrink-0">{String(language.voiceCount)}</span>
            </label>
          )
        })}
      </div>
    </section>
  )
}
