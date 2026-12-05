// Supplements: no mac-os-provider.contract.yaml exists for this module on purpose.
// Covers: MacOsProvider voice lookup, the speed-to-words-per-minute mapping and the delegation to the macOS speech
// lib. This is a Vitest fallback because contract yaml cannot load this subject: the module imports
// `#src/main/lib/mac-os/speech` and the `TtsProvider` enum from `#src/shared/types`, which the contract runner
// cannot resolve outside Vite's pipeline. The speech lib singleton is replaced, so no process is ever spawned.
import { beforeEach, describe, expect, it, vi } from 'vitest'

import { TtsProvider } from '#src/shared/types'

const speechMock = vi.hoisted(() => {
  return {
    cancel: vi.fn((): Promise<void> => Promise.resolve()),
    defaultSpeechRateWpm: vi.fn((): number => 180),
    hasVoice: vi.fn((): boolean => false),
    speak: vi.fn((): Promise<void> => Promise.resolve()),
  }
})

vi.mock('#src/main/lib/mac-os/speech', () => {
  return { macOsSpeechSingleton: () => speechMock }
})

const { MacOsProvider } = await import('#src/main/lib/mac-os/mac-os-provider')

describe('MacOsProvider', () => {
  beforeEach(() => {
    speechMock.cancel.mockReturnValue(Promise.resolve())
    speechMock.defaultSpeechRateWpm.mockReturnValue(180)
    speechMock.hasVoice.mockReturnValue(false)
    speechMock.speak.mockReturnValue(Promise.resolve())
  })

  it('is the macOS provider', () => {
    expect(new MacOsProvider().provider).toBe(TtsProvider.MACOS)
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

  it('speaks through the speech lib with the voice name, the text and the start callback', async () => {
    const onStarted = vi.fn()

    await new MacOsProvider().speakAloud({ onStarted, speed: 1, text: 'Hello there.', voice: 'MACOS/Samantha' })

    expect(speechMock.speak).toHaveBeenCalledWith({
      onStarted,
      rateWpm: 180,
      text: 'Hello there.',
      voice: 'Samantha',
    })
    expect(speechMock.defaultSpeechRateWpm).toHaveBeenCalledWith({ voice: 'Samantha' })
  })

  it('scales the default rate of the voice by the requested speed', async () => {
    const provider = new MacOsProvider()

    speechMock.defaultSpeechRateWpm.mockReturnValue(203)
    await provider.speakAloud({ onStarted: vi.fn(), speed: 1, text: 'a', voice: 'MACOS/Samantha' })
    expect(speechMock.speak).toHaveBeenLastCalledWith(expect.objectContaining({ rateWpm: 203 }))

    await provider.speakAloud({ onStarted: vi.fn(), speed: 1.15, text: 'a', voice: 'MACOS/Samantha' })
    expect(speechMock.speak).toHaveBeenLastCalledWith(expect.objectContaining({ rateWpm: 233 }))

    await provider.speakAloud({ onStarted: vi.fn(), speed: 0.5, text: 'a', voice: 'MACOS/Samantha' })
    expect(speechMock.speak).toHaveBeenLastCalledWith(expect.objectContaining({ rateWpm: 102 }))

    speechMock.defaultSpeechRateWpm.mockReturnValue(180)
    await provider.speakAloud({ onStarted: vi.fn(), speed: 2, text: 'a', voice: 'MACOS/Karen' })
    expect(speechMock.speak).toHaveBeenLastCalledWith(expect.objectContaining({ rateWpm: 360 }))
  })

  it('propagates a failed utterance', async () => {
    speechMock.speak.mockRejectedValue(new Error('macOS could not speak the text.'))

    await expect(
      new MacOsProvider().speakAloud({ onStarted: vi.fn(), speed: 1, text: 'a', voice: 'MACOS/Samantha' }),
    ).rejects.toThrow('macOS could not speak the text.')
  })

  it('cancels the running utterance on cancelActive and on dispose', async () => {
    const provider = new MacOsProvider()

    await provider.cancelActive()
    provider.dispose()

    expect(speechMock.cancel).toHaveBeenCalledTimes(2)
  })
})
