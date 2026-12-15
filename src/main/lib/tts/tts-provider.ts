import type { TtsProvider } from '#src/shared/types'

export interface StreamingTtsProviderAdapter {
  readonly provider: TtsProvider
  readonly hasDownloadableVoices: boolean
  hasVoiceModelFiles(params: { voice: string }): boolean
  prepareVoice?(params: { speed: number; voice: string }): void
  ensureReadyForVoice(params: { voice: string }): Promise<{ sampleRate: number }>
  synthesize(params: { text: string; voice: string; speed: number; onChunk: (chunk: Buffer) => void }): Promise<void>
  cancelActive(): Promise<void>
  dispose(): void
}

export type TtsProviderAdapter = StreamingTtsProviderAdapter
