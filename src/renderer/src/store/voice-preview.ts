import { create } from 'zustand'

import { api } from '#src/renderer/src/api'
import { TtsState, type TtsStatus } from '#src/shared/types'

interface VoicePreviewStore {
  status: TtsStatus
  init: () => void
  isVoicePlaying: (voiceId: string) => boolean
  load: () => Promise<void>
  preview: (voiceId: string) => Promise<void>
  replace: (status: TtsStatus) => void
  stop: () => Promise<void>
}

const statusSubscription: { isPushReceived: boolean; unsubscribe: (() => void) | null } = {
  isPushReceived: false,
  unsubscribe: null,
}

export const useVoicePreviewStore = create<VoicePreviewStore>((set, get) => ({
  init: () => {
    if (statusSubscription.unsubscribe !== null) {
      return
    }
    statusSubscription.isPushReceived = false
    statusSubscription.unsubscribe = api.onTtsStatus((status) => {
      statusSubscription.isPushReceived = true
      get().replace(status)
    })
    void get().load()
  },

  isVoicePlaying: (voiceId) => {
    const { status } = get()
    if (status.state !== TtsState.SYNTHESIZING && status.state !== TtsState.READING) {
      return false
    }

    return status.voice === voiceId
  },

  load: async () => {
    const status = await api.getTtsStatus()
    if (statusSubscription.isPushReceived) {
      return
    }
    set({ status })
  },

  preview: async (voiceId) => {
    await api.previewVoice(voiceId).catch(() => {
      return false
    })
  },

  replace: (status) => {
    set({ status })
  },

  status: { state: TtsState.IDLE },

  stop: async () => {
    await api.stop().catch(() => {
      return false
    })
  },
}))
