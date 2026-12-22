import type { Settings } from '#src/shared/types'

export const settingsChangeUtil = {
  toShortcutSnapshot(params: Pick<Settings, 'autoShortcut' | 'languageBindings' | 'stopShortcut'>): string {
    const { autoShortcut, languageBindings, stopShortcut } = params
    const bindings = languageBindings.map((binding) => {
      return [binding.langCode, binding.shortcut]
    })

    return JSON.stringify([autoShortcut, stopShortcut, bindings])
  },

  toTrayMenuSnapshot(params: Pick<Settings, 'languageBindings'>): string {
    const { languageBindings } = params
    const bindings = languageBindings.map((binding) => {
      return [binding.langCode, binding.voice]
    })

    return JSON.stringify(bindings)
  },
}
