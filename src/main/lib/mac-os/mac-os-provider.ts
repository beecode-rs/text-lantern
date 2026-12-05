import { macOsSpeechSingleton } from '#src/main/lib/mac-os/speech'
import type { SystemPlaybackTtsProviderAdapter } from '#src/main/lib/tts/tts-provider'
import { TtsProvider } from '#src/shared/types'
import { voiceIdParser } from '#src/shared/voice/voice-id'

export class MacOsProvider implements SystemPlaybackTtsProviderAdapter {
  readonly provider: TtsProvider = TtsProvider.MACOS

  hasVoiceModelFiles(params: { voice: string }): boolean {
    const { name } = voiceIdParser.parse({ id: params.voice })

    return macOsSpeechSingleton().hasVoice({ name })
  }

  async speakAloud(params: { onStarted: () => void; speed: number; text: string; voice: string }): Promise<void> {
    const { onStarted, speed, text } = params
    const { name } = voiceIdParser.parse({ id: params.voice })

    await macOsSpeechSingleton().speak({
      onStarted,
      rateWpm: this._speechRateWpm({ speed, voice: name }),
      text,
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
