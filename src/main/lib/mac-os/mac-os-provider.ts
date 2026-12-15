import { macOsSpeechSingleton } from '#src/main/lib/mac-os/speech'
import { type StreamingTtsProviderAdapter } from '#src/main/lib/tts/tts-provider'
import { constant } from '#src/main/util/constants'
import { TtsProvider } from '#src/shared/types'
import { voiceIdParser } from '#src/shared/voice/voice-id'

export class MacOsProvider implements StreamingTtsProviderAdapter {
  readonly provider: TtsProvider = TtsProvider.MACOS

  readonly hasDownloadableVoices = false

  hasVoiceModelFiles(params: { voice: string }): boolean {
    const { name } = voiceIdParser.parse({ id: params.voice })

    return macOsSpeechSingleton().hasVoice({ name })
  }

  prepareVoice(params: { speed: number; voice: string }): void {
    const { name } = voiceIdParser.parse({ id: params.voice })
    macOsSpeechSingleton().prepareVoice({
      rateWpm: this._speechRateWpm({ speed: params.speed, voice: name }),
      voice: name,
    })
  }

  async ensureReadyForVoice(params: { voice: string }): Promise<{ sampleRate: number }> {
    const { name } = voiceIdParser.parse({ id: params.voice })
    await macOsSpeechSingleton().ensureVoiceInstalled({ voice: name })

    return { sampleRate: constant().macOsSpeech.outputSampleRateHz }
  }

  async synthesize(params: {
    text: string
    voice: string
    speed: number
    onChunk: (chunk: Buffer) => void
  }): Promise<void> {
    const { name } = voiceIdParser.parse({ id: params.voice })
    await macOsSpeechSingleton().synthesize({
      onChunk: params.onChunk,
      rateWpm: this._speechRateWpm({ speed: params.speed, voice: name }),
      text: params.text,
      voice: name,
    })
  }

  cancelActive(): Promise<void> {
    return macOsSpeechSingleton().cancel()
  }

  dispose(): void {
    void macOsSpeechSingleton().cancel()
  }

  protected _speechRateWpm(params: { speed: number; voice: string }): number {
    const defaultRateWpm = macOsSpeechSingleton().defaultSpeechRateWpm({ voice: params.voice })

    return Math.round(defaultRateWpm * params.speed)
  }
}
