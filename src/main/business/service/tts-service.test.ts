// Supplements: no tts-service.contract.yaml exists for this module on purpose.
// Covers: the TtsService branch for providers that play audio itself (the macOS provider): the text is cleaned and
// capped as for every provider, the status moves LISTENING, SYNTHESIZING, READING, IDLE; Stop cancels the provider
// and ignores callbacks that arrive late; failures surface as ERROR; prewarming skips such providers; the streaming
// path keeps reporting a missing voice model. The History receives the text as it was read, never the cleaned one,
// and a replayed entry is cleaned and capped again. This is a Vitest fallback because contract yaml cannot express
// it: tts-service transitively imports `electron` (`#src/main/util/constants` reads `app.isPackaged` during module
// evaluation, `#src/main/lib/selection` imports clipboard/systemPreferences), and contract mocks intercept unit
// calls, not module-load property reads on an npm package. The provider registry and the History storage are
// replaced with fakes.
import { type Mock, beforeEach, describe, expect, it, vi } from 'vitest'

import type { TtsProviderAdapter } from '#src/main/lib/tts/tts-provider'
import {
  type HistoryEntry,
  type LanguageBinding,
  type Settings,
  TtsProvider,
  TtsState,
  type TtsStatus,
} from '#src/shared/types'

const registryMock = vi.hoisted(() => {
  return { providerFor: vi.fn() }
})

const historyMock = vi.hoisted(() => {
  return { add: vi.fn<(params: { text: string; voice: string }) => HistoryEntry[]>() }
})

vi.mock('electron', () => ({
  app: {
    getAppPath: vi.fn((): string => '/tmp/text-lantern-test'),
    getPath: vi.fn((): string => '/tmp/text-lantern-test'),
    isPackaged: false,
  },
  clipboard: {},
  systemPreferences: {},
}))

vi.mock('#src/main/lib/tts/provider-registry', () => {
  return { ttsProviderRegistrySingleton: () => registryMock }
})

vi.mock('#src/main/dal/history-dal', () => {
  return { historyDalSingleton: () => historyMock }
})

const { TtsService } = await import('#src/main/business/service/tts-service')

type TtsServiceInstance = InstanceType<typeof TtsService>

type SpeakAloudParams = { onStarted: () => void; speed: number; text: string; voice: string }

type FakeSystemPlaybackProvider = {
  cancelActive: Mock<() => Promise<void>>
  dispose: Mock<() => void>
  hasVoiceModelFiles: Mock<() => boolean>
  provider: TtsProvider
  speakAloud: Mock<(params: SpeakAloudParams) => Promise<void>>
}

type FakeStreamingProvider = {
  cancelActive: Mock<() => Promise<void>>
  dispose: Mock<() => void>
  ensureReadyForVoice: Mock<() => Promise<{ sampleRate: number }>>
  hasVoiceModelFiles: Mock<() => boolean>
  provider: TtsProvider
  synthesize: Mock<() => Promise<void>>
}

class TestTtsService extends TtsService {
  isSystemPlaybackForTest(provider: TtsProviderAdapter): boolean {
    return this._isSystemPlayback(provider)
  }
}

const flushMicrotasks = async (): Promise<void> => {
  await new Promise<void>((resolve) => {
    setImmediate(resolve)
  })
}

const createSystemPlaybackProvider = (
  speakAloud: (params: SpeakAloudParams) => Promise<void>,
): FakeSystemPlaybackProvider => {
  return {
    cancelActive: vi.fn((): Promise<void> => Promise.resolve()),
    dispose: vi.fn(),
    hasVoiceModelFiles: vi.fn((): boolean => false),
    provider: TtsProvider.MACOS,
    speakAloud: vi.fn(speakAloud),
  }
}

const createStreamingProvider = (): FakeStreamingProvider => {
  return {
    cancelActive: vi.fn((): Promise<void> => Promise.resolve()),
    dispose: vi.fn(),
    ensureReadyForVoice: vi.fn((): Promise<{ sampleRate: number }> => Promise.resolve({ sampleRate: 16000 })),
    hasVoiceModelFiles: vi.fn((): boolean => false),
    provider: TtsProvider.KOKORO,
    synthesize: vi.fn((): Promise<void> => Promise.resolve()),
  }
}

const createBinding = (overrides: Partial<LanguageBinding> = {}): LanguageBinding => {
  return {
    id: 'en',
    langCode: 'en',
    rateOverride: 1,
    shouldOverrideRate: false,
    shortcut: '',
    voice: 'MACOS/Samantha',
    ...overrides,
  }
}

const createSettings = (params: { binding?: LanguageBinding; maxChars?: number; rate?: number } = {}): Settings => {
  return {
    autoShortcut: '',
    fallbackLang: '',
    historyLimit: 5,
    languageBindings: [params.binding ?? createBinding()],
    maxChars: params.maxChars ?? 6000,
    playbackStartDelayMs: 500,
    rate: params.rate ?? 1,
    schemaVersion: 4,
    shouldBleepWhileLoadingModel: true,
    shouldCleanText: true,
    shouldCloseToTray: false,
    shouldStartHidden: true,
    shouldStripBrackets: false,
    stopShortcut: '',
    theme: 'system',
  }
}

const recordStatuses = (service: TtsServiceInstance): TtsStatus[] => {
  const statuses: TtsStatus[] = []
  service.events.on('status', (status: TtsStatus) => {
    statuses.push(status)
  })

  return statuses
}

const statesOf = (statuses: TtsStatus[]): TtsState[] => {
  return statuses.map((status) => {
    return status.state
  })
}

const speakWithSystemPlayback = async (params: {
  provider: FakeSystemPlaybackProvider
  service: TtsServiceInstance
  settings: Settings
  text: string
}): Promise<TtsStatus[]> => {
  const statuses = recordStatuses(params.service)
  registryMock.providerFor.mockReturnValue(params.provider)

  await params.service.speak({
    lang: 'en',
    settings: params.settings,
    shouldSkipHistory: true,
    text: params.text,
  })

  return statuses
}

describe('TtsService._isSystemPlayback', () => {
  it('recognises a provider that plays audio itself', () => {
    const systemPlayback = createSystemPlaybackProvider((): Promise<void> => Promise.resolve())

    expect(new TestTtsService().isSystemPlaybackForTest(systemPlayback)).toBe(true)
  })

  it('does not mistake a streaming provider for one', () => {
    expect(new TestTtsService().isSystemPlaybackForTest(createStreamingProvider())).toBe(false)
  })
})

describe('TtsService.speak with a provider that plays audio itself', () => {
  let service: TtsServiceInstance

  beforeEach(() => {
    service = new TtsService()
  })

  it('cleans the text and reports LISTENING, SYNTHESIZING, READING and IDLE', async () => {
    const provider = createSystemPlaybackProvider((params: SpeakAloudParams): Promise<void> => {
      params.onStarted()

      return Promise.resolve()
    })
    const statuses = await speakWithSystemPlayback({
      provider,
      service,
      settings: createSettings(),
      text: '  Visit https://example.com now.  ',
    })

    expect(provider.speakAloud).toHaveBeenCalledWith({
      onStarted: expect.any(Function),
      speed: 1,
      text: 'Visit now.',
      voice: 'MACOS/Samantha',
    })
    expect(statesOf(statuses)).toEqual([
      TtsState.IDLE,
      TtsState.LISTENING,
      TtsState.SYNTHESIZING,
      TtsState.READING,
      TtsState.IDLE,
    ])
    expect(statuses[2]).toEqual({ state: TtsState.SYNTHESIZING, voice: 'MACOS/Samantha' })
    expect(statuses[3]).toEqual({ state: TtsState.READING, voice: 'MACOS/Samantha' })
    expect(service.isReading()).toBe(false)
  })

  it('passes the per-language speed override instead of the global speed', async () => {
    const provider = createSystemPlaybackProvider((): Promise<void> => Promise.resolve())

    await speakWithSystemPlayback({
      provider,
      service,
      settings: createSettings({ binding: createBinding({ rateOverride: 1.5, shouldOverrideRate: true }), rate: 2 }),
      text: 'Hello.',
    })

    expect(provider.speakAloud).toHaveBeenCalledWith(expect.objectContaining({ speed: 1.5 }))
  })

  it('passes the global speed when the language has no override', async () => {
    const provider = createSystemPlaybackProvider((): Promise<void> => Promise.resolve())

    await speakWithSystemPlayback({ provider, service, settings: createSettings({ rate: 2 }), text: 'Hello.' })

    expect(provider.speakAloud).toHaveBeenCalledWith(expect.objectContaining({ speed: 2 }))
  })

  it('caps the text to the configured character limit', async () => {
    const provider = createSystemPlaybackProvider((): Promise<void> => Promise.resolve())

    await speakWithSystemPlayback({ provider, service, settings: createSettings({ maxChars: 5 }), text: 'Hello world' })

    expect(provider.speakAloud).toHaveBeenCalledWith(expect.objectContaining({ text: 'Hello …' }))
  })

  it('goes back to IDLE without speaking when the selection holds no text', async () => {
    const provider = createSystemPlaybackProvider((): Promise<void> => Promise.resolve())
    const statuses = await speakWithSystemPlayback({ provider, service, settings: createSettings(), text: '   ' })

    expect(provider.speakAloud).not.toHaveBeenCalled()
    expect(statesOf(statuses)).toEqual([TtsState.IDLE, TtsState.LISTENING, TtsState.IDLE])
  })

  it('reports ERROR with the provider message when speaking fails', async () => {
    const provider = createSystemPlaybackProvider((): Promise<void> => {
      return Promise.reject(new Error('Voice "Samantha" is not installed on this Mac.'))
    })
    const statuses = await speakWithSystemPlayback({ provider, service, settings: createSettings(), text: 'Hello.' })

    expect(statesOf(statuses)).toEqual([TtsState.IDLE, TtsState.LISTENING, TtsState.SYNTHESIZING, TtsState.ERROR])
    expect(statuses.at(-1)).toEqual({
      error: 'Voice "Samantha" is not installed on this Mac.',
      state: TtsState.ERROR,
    })
    expect(service.isReading()).toBe(false)
  })

  it('does not ask such a provider for voice model files, which it cannot download', async () => {
    const provider = createSystemPlaybackProvider((): Promise<void> => Promise.resolve())

    await speakWithSystemPlayback({ provider, service, settings: createSettings(), text: 'Hello.' })

    expect(provider.hasVoiceModelFiles).not.toHaveBeenCalled()
  })

  it('cancels the provider on stop and ignores a start that arrives afterwards', async () => {
    const onStartCallbacks: (() => void)[] = []
    const provider = createSystemPlaybackProvider((params: SpeakAloudParams): Promise<void> => {
      onStartCallbacks.push(params.onStarted)

      return new Promise<void>(() => undefined)
    })
    const statuses = recordStatuses(service)
    registryMock.providerFor.mockReturnValue(provider)

    const speaking = service.speak({
      lang: 'en',
      settings: createSettings(),
      shouldSkipHistory: true,
      text: 'A long text that is still being spoken.',
    })
    await flushMicrotasks()

    expect(service.isReading()).toBe(true)

    await service.stop()

    expect(provider.cancelActive).toHaveBeenCalledTimes(1)
    expect(service.isReading()).toBe(false)

    onStartCallbacks[0]?.()

    expect(statesOf(statuses)).toEqual([TtsState.IDLE, TtsState.LISTENING, TtsState.SYNTHESIZING, TtsState.IDLE])

    void speaking
  })
})

describe('TtsService.speak history', () => {
  let provider: FakeSystemPlaybackProvider

  let service: TtsServiceInstance

  beforeEach(() => {
    provider = createSystemPlaybackProvider((): Promise<void> => Promise.resolve())
    registryMock.providerFor.mockReturnValue(provider)
    service = new TtsService()
  })

  it('records the text as it was read, while the voice receives the cleaned and capped one', async () => {
    await service.speak({
      lang: 'en',
      settings: createSettings({ maxChars: 4 }),
      text: 'Read [this](https://example.com) now.',
    })

    expect(historyMock.add).toHaveBeenCalledTimes(1)
    expect(historyMock.add).toHaveBeenCalledWith({
      text: 'Read [this](https://example.com) now.',
      voice: 'MACOS/Samantha',
    })
    expect(provider.speakAloud).toHaveBeenCalledWith(expect.objectContaining({ text: 'Read …' }))
  })

  it('cleans and caps a replayed entry the same way as the original reading, without recording it again', async () => {
    const settings = createSettings({ maxChars: 4 })
    const originalText = 'Read [this](https://example.com) now.'

    await service.speak({ lang: 'en', settings, text: originalText })
    expect(historyMock.add).toHaveBeenCalledWith({ text: originalText, voice: 'MACOS/Samantha' })
    const recorded = historyMock.add.mock.calls[0]?.[0]
    await service.speak({ lang: 'en', settings, shouldSkipHistory: true, text: recorded?.text })

    expect(historyMock.add).toHaveBeenCalledTimes(1)
    expect(provider.speakAloud).toHaveBeenNthCalledWith(1, expect.objectContaining({ text: 'Read …' }))
    expect(provider.speakAloud).toHaveBeenNthCalledWith(2, expect.objectContaining({ text: 'Read …' }))
  })

  it('does not record a reading that skips the history', async () => {
    await service.speak({ lang: 'en', settings: createSettings(), shouldSkipHistory: true, text: 'Hello.' })

    expect(historyMock.add).not.toHaveBeenCalled()
    expect(provider.speakAloud).toHaveBeenCalledWith(expect.objectContaining({ text: 'Hello.' }))
  })

  it('does not record a reading when the cleaner leaves no text', async () => {
    await service.speak({ lang: 'en', settings: createSettings(), text: 'https://example.com' })

    expect(historyMock.add).not.toHaveBeenCalled()
    expect(provider.speakAloud).not.toHaveBeenCalled()
  })
})

describe('TtsService.prewarmVoice', () => {
  it('skips a provider that plays audio itself, since it has nothing to warm up', async () => {
    const provider = createSystemPlaybackProvider((): Promise<void> => Promise.resolve())
    registryMock.providerFor.mockReturnValue(provider)

    await expect(new TtsService().prewarmVoice({ voice: 'MACOS/Samantha' })).resolves.toBeUndefined()

    expect(provider.speakAloud).not.toHaveBeenCalled()
  })
})

describe('TtsService.speak with a streaming provider', () => {
  it('keeps reporting a voice whose model is not downloaded', async () => {
    const provider = createStreamingProvider()
    const service = new TtsService()
    const statuses = recordStatuses(service)
    registryMock.providerFor.mockReturnValue(provider)

    await service.speak({
      lang: 'en',
      settings: createSettings({ binding: createBinding({ voice: 'KOKORO/af_heart' }) }),
      shouldSkipHistory: true,
      text: 'Hello.',
    })

    expect(provider.hasVoiceModelFiles).toHaveBeenCalledWith({ voice: 'KOKORO/af_heart' })
    expect(statesOf(statuses)).toEqual([TtsState.IDLE, TtsState.LISTENING, TtsState.ERROR])
    expect(statuses.at(-1)).toEqual({
      error: 'Voice "KOKORO/af_heart" is not downloaded. Open Settings → Models.',
      state: TtsState.ERROR,
    })
  })
})

describe('TtsService.previewVoice', () => {
  it('speaks the sample line with the given voice and speed, without a language binding', async () => {
    const provider = createSystemPlaybackProvider((params: SpeakAloudParams): Promise<void> => {
      params.onStarted()

      return Promise.resolve()
    })
    const service = new TtsService()
    const statuses = recordStatuses(service)
    registryMock.providerFor.mockReturnValue(provider)

    await service.previewVoice({
      settings: { ...createSettings({ rate: 1.2 }), languageBindings: [] },
      voice: 'MACOS/Samantha (English (US))',
    })

    expect(provider.speakAloud).toHaveBeenCalledWith({
      onStarted: expect.any(Function),
      speed: 1.2,
      text: 'This is a test for the Mac native voice, Samantha (English (US)).',
      voice: 'MACOS/Samantha (English (US))',
    })
    expect(provider.hasVoiceModelFiles).not.toHaveBeenCalled()
    expect(statesOf(statuses)).toEqual([TtsState.IDLE, TtsState.SYNTHESIZING, TtsState.READING, TtsState.IDLE])
    expect(statuses[2]).toEqual({ state: TtsState.READING, voice: 'MACOS/Samantha (English (US))' })
    expect(service.isReading()).toBe(false)
  })

  it('reports ERROR with the provider message when the sample cannot be spoken', async () => {
    const provider = createSystemPlaybackProvider((): Promise<void> => {
      return Promise.reject(new Error('Voice "Karen" is not installed on this Mac.'))
    })
    const service = new TtsService()
    const statuses = recordStatuses(service)
    registryMock.providerFor.mockReturnValue(provider)

    await service.previewVoice({ settings: createSettings(), voice: 'MACOS/Karen' })

    expect(statesOf(statuses)).toEqual([TtsState.IDLE, TtsState.SYNTHESIZING, TtsState.ERROR])
    expect(statuses.at(-1)).toEqual({
      error: 'Voice "Karen" is not installed on this Mac.',
      state: TtsState.ERROR,
    })
    expect(service.isReading()).toBe(false)
  })

  it('reports ERROR for a voice that has no sample preview', async () => {
    const provider = createStreamingProvider()
    const service = new TtsService()
    const statuses = recordStatuses(service)
    registryMock.providerFor.mockReturnValue(provider)

    await service.previewVoice({ settings: createSettings(), voice: 'KOKORO/af_heart' })

    expect(provider.synthesize).not.toHaveBeenCalled()
    expect(statesOf(statuses)).toEqual([TtsState.IDLE, TtsState.ERROR])
    expect(statuses.at(-1)).toEqual({
      error: 'Voice "KOKORO/af_heart" cannot be previewed here. Only macOS voices have a sample preview.',
      state: TtsState.ERROR,
    })
  })

  it('cancels the running sample on stop', async () => {
    const provider = createSystemPlaybackProvider((): Promise<void> => {
      return new Promise<void>(() => undefined)
    })
    const service = new TtsService()
    const statuses = recordStatuses(service)
    registryMock.providerFor.mockReturnValue(provider)

    const previewing = service.previewVoice({ settings: createSettings(), voice: 'MACOS/Samantha' })
    await flushMicrotasks()

    expect(service.isReading()).toBe(true)

    await service.stop()

    expect(provider.cancelActive).toHaveBeenCalledTimes(1)
    expect(statesOf(statuses)).toEqual([TtsState.IDLE, TtsState.SYNTHESIZING, TtsState.IDLE])

    void previewing
  })
})
