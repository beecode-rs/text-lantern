import { TtsProvider } from '#src/shared/types'

export const TTS_PROVIDER_LABEL: Record<TtsProvider, string> = {
  [TtsProvider.KOKORO]: 'Kokoro',
  [TtsProvider.MACOS]: 'macOS',
  [TtsProvider.PIPER]: 'Piper',
}
