// Supplements: no mac-os-provider.contract.yaml exists for this module on purpose.
// Covers: MacOsProvider voice lookup, the speed-to-words-per-minute mapping and the delegation to the macOS speech
// lib: preparing a voice ahead of the text, checking that a voice is installed, and streaming through it. This is a
// Vitest fallback because contract yaml cannot load this subject: the module imports `#src/main/lib/mac-os/speech` and
// the `TtsProvider` enum from `#src/shared/types`, which the contract runner cannot resolve outside Vite's pipeline.
// The speech lib singleton and `electron` are replaced, so no process is ever spawned.
import { beforeEach, describe, expect, it, vi } from 'vitest'

import { TtsProvider } from '#src/shared/types'

const speechMock = vi.hoisted(() => {
  return {
    cancel: vi.fn((): Promise<void> => Promise.resolve()),
    defaultSpeechRateWpm: vi.fn((): number => 180),
    ensureVoiceInstalled: vi.fn((): Promise<void> => Promise.resolve()),
    hasVoice: vi.fn((): boolean => false),
    prepareVoice: vi.fn(),
    synthesize: vi.fn((): Promise<void> => Promise.resolve()),
  }
})

vi.mock('electron', () => ({
  app: {
    getAppPath: vi.fn((): string => '/tmp/text-lantern-test'),
    getPath: vi.fn((): string => '/tmp/text-lantern-test'),
    isPackaged: false,
  },
}))

vi.mock('#src/main/lib/mac-os/speech', () => {
  return { macOsSpeechSingleton: () => speechMock }
})

const { MacOsProvider } = await import('#src/main/lib/mac-os/mac-os-provider')
const { constant } = await import('#src/main/util/constants')

describe('MacOsProvider', () => {
  beforeEach(() => {
    speechMock.cancel.mockReturnValue(Promise.resolve())
    speechMock.defaultSpeechRateWpm.mockReturnValue(180)
    speechMock.ensureVoiceInstalled.mockReturnValue(Promise.resolve())
    speechMock.hasVoice.mockReturnValue(false)
    speechMock.prepareVoice.mockReset()
    speechMock.synthesize.mockReturnValue(Promise.resolve())
  })

  it('is the macOS provider, whose voices are installed by macOS and never downloaded', () => {
    const provider = new MacOsProvider()

    expect(provider.provider).toBe(TtsProvider.MACOS)
    expect(provider.hasDownloadableVoices).toBe(false)
  })

  it('looks a voice up by the name inside its id', () => {
    speechMock.hasVoice.mockReturnValue(true)

    expect(new MacOsProvider().hasVoiceModelFiles({ voice: 'MACOS/Samantha' })).toBe(true)
    expect(speechMock.hasVoice).toHaveBeenLastCalledWith({ name: 'Samantha' })

    expect(new MacOsProvider().hasVoiceModelFiles({ voice: 'MACOS/Eddy (English (US))' })).toBe(true)
    expect(speechMock.hasVoice).toHaveBeenLastCalledWith({ name: 'Eddy (English (US))' })

    speechMock.hasVoice.mockReturnValue(false)

    expect(new MacOsProvider().hasVoiceModelFiles({ voice: 'MACOS/Removed Voice' })).toBe(false)
  })

  it('prepares say with the voice name and the rate of the requested speed, before any text exists', () => {
    new MacOsProvider().prepareVoice({ speed: 1.15, voice: 'MACOS/Samantha' })

    expect(speechMock.prepareVoice).toHaveBeenCalledWith({ rateWpm: 207, voice: 'Samantha' })
    expect(speechMock.ensureVoiceInstalled).not.toHaveBeenCalled()
    expect(speechMock.synthesize).not.toHaveBeenCalled()
  })

  it('reports the voice ready at the rate say is asked to write, once it is installed', async () => {
    await expect(new MacOsProvider().ensureReadyForVoice({ voice: 'MACOS/Samantha' })).resolves.toEqual({
      sampleRate: constant().macOsSpeech.outputSampleRateHz,
    })
    expect(speechMock.ensureVoiceInstalled).toHaveBeenCalledWith({ voice: 'Samantha' })
  })

  it('passes a voice that is not installed on as an error', async () => {
    speechMock.ensureVoiceInstalled.mockRejectedValue(new Error('Voice "Karen" is not installed on this Mac.'))

    await expect(new MacOsProvider().ensureReadyForVoice({ voice: 'MACOS/Karen' })).rejects.toThrow(
      'Voice "Karen" is not installed on this Mac.',
    )
  })

  it('streams the text through the speech lib with the voice name and the rate', async () => {
    const onChunk = vi.fn()

    await new MacOsProvider().synthesize({ onChunk, speed: 1, text: 'Hello there.', voice: 'MACOS/Samantha' })

    expect(speechMock.synthesize).toHaveBeenCalledWith({
      onChunk,
      rateWpm: 180,
      text: 'Hello there.',
      voice: 'Samantha',
    })
    expect(speechMock.defaultSpeechRateWpm).toHaveBeenCalledWith({ voice: 'Samantha' })
  })

  it('scales the default rate of the voice by the requested speed', async () => {
    const provider = new MacOsProvider()
    const speak = (speed: number): Promise<void> => {
      return provider.synthesize({ onChunk: vi.fn(), speed, text: 'a', voice: 'MACOS/Samantha' })
    }

    speechMock.defaultSpeechRateWpm.mockReturnValue(203)
    await speak(1)
    expect(speechMock.synthesize).toHaveBeenLastCalledWith(expect.objectContaining({ rateWpm: 203 }))

    await speak(1.15)
    expect(speechMock.synthesize).toHaveBeenLastCalledWith(expect.objectContaining({ rateWpm: 233 }))

    await speak(0.5)
    expect(speechMock.synthesize).toHaveBeenLastCalledWith(expect.objectContaining({ rateWpm: 102 }))

    speechMock.defaultSpeechRateWpm.mockReturnValue(180)
    await provider.synthesize({ onChunk: vi.fn(), speed: 2, text: 'a', voice: 'MACOS/Karen' })
    expect(speechMock.synthesize).toHaveBeenLastCalledWith(expect.objectContaining({ rateWpm: 360 }))
  })

  it('propagates a failed utterance', async () => {
    speechMock.synthesize.mockRejectedValue(new Error('macOS could not speak the text.'))

    await expect(
      new MacOsProvider().synthesize({ onChunk: vi.fn(), speed: 1, text: 'a', voice: 'MACOS/Samantha' }),
    ).rejects.toThrow('macOS could not speak the text.')
  })

  it('cancels the running utterance on cancelActive and on dispose', async () => {
    const provider = new MacOsProvider()

    await provider.cancelActive()
    provider.dispose()

    expect(speechMock.cancel).toHaveBeenCalledTimes(2)
  })
})
