import type { TtsProvider } from '#src/shared/types'

export interface TtsProviderAdapterBase {
  readonly provider: TtsProvider
  hasVoiceModelFiles(params: { voice: string }): boolean
  cancelActive(): Promise<void>
  dispose(): void
}

export interface StreamingTtsProviderAdapter extends TtsProviderAdapterBase {
  ensureReadyForVoice(params: { voice: string }): Promise<{ sampleRate: number }>
  synthesize(params: { text: string; voice: string; speed: number; onChunk: (chunk: Buffer) => void }): Promise<void>
}

export interface SystemPlaybackTtsProviderAdapter extends TtsProviderAdapterBase {
  speakAloud(params: { onStarted: () => void; speed: number; text: string; voice: string }): Promise<void>
}

export type TtsProviderAdapter = StreamingTtsProviderAdapter | SystemPlaybackTtsProviderAdapter
