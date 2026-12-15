import { create } from 'zustand'

import { api } from '#src/renderer/src/api'
import type { Lang } from '#src/shared/types'

const DEFAULT_INPUT_TEXT =
  '<note>Sold 15.000 items for 15,000.00 at /this/is/a/long/folder/path, see someStrangeValue.</note>'

interface PreprocessingStore {
  inputText: string
  langCode: Lang
  outputLangCode: string | null
  outputText: string
  setInputText: (inputText: string) => void
  setLangCode: (langCode: Lang) => void
  run: () => Promise<void>
}

export const usePreprocessingStore = create<PreprocessingStore>((set, get) => ({
  inputText: DEFAULT_INPUT_TEXT,
  langCode: 'auto',
  outputLangCode: null,
  outputText: '',
  run: async () => {
    const { inputText, langCode } = get()
    const result = await api.preprocessText(langCode, inputText)

    set({ outputLangCode: result.langCode, outputText: result.text })
  },
  setInputText: (inputText) => {
    set({ inputText })
  },
  setLangCode: (langCode) => {
    set({ langCode })
  },
}))
