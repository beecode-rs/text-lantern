// Supplements: no tts-service.contract.yaml exists for this module on purpose.
// Covers: the TtsService reading flow for every provider, macOS voices included, since all of them now stream their
// audio: the text is prepared the way the settings say (cleaned and capped by default, only trimmed while the master
// switch of the preprocessing is off, and its numbers formatted for the language of the voice that reads), the voice is
// prepared before the selection is even read but only after LISTENING went out and the event loop turned once, so the
// tray icon repaints before any slow work starts (the binding of the requested language, or the one auto-detect settled on
// last time), the status moves LISTENING, SYNTHESIZING, READING and only then to IDLE once the playback reports the end
// of its own run; Stop no longer waits for a provider to finish cancelling but the next reading does; callbacks and
// playback ends of superseded runs are ignored; failures surface as ERROR; prewarming skips providers that cannot
// download voices. The History receives the text as it was read, never the cleaned one, and a replayed entry is prepared
// again. The voices that are downloaded get unloaded after the configured idle time: every reading, stop and prewarm
// restarts the countdown, nothing unloads while a reading or a prewarm runs, 0 minutes never unloads, and only a changed
// setting restarts it. Audio goes out in frames of whole multiples of the frame size, capped, with the bytes and their
// order unchanged and nothing more held back than one frame. This is a Vitest fallback because contract yaml cannot express it: tts-service transitively imports `electron`
// (`#src/main/util/constants` reads `app.isPackaged` during module evaluation), and contract mocks intercept unit
// calls, not module-load property reads on an npm package. The provider registry, the selection grab, the History and
// the settings storage are replaced with fakes. Language detection runs for real (tinyld), so the fixtures are full sentences.
import { type Mock, afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import {
  BracketType,
  type HistoryEntry,
  type LanguageBinding,
  MacPermission,
  type Settings,
  type TextPreprocessing,
  type TextPreprocessingStrategy,
  TtsProvider,
  TtsState,
  type TtsStatus,
} from '#src/shared/types'

const registryMock = vi.hoisted(() => {
  return { disposeAll: vi.fn(), disposeDownloadable: vi.fn(), providerFor: vi.fn() }
})

const settingsMock = vi.hoisted(() => {
  return { get: vi.fn((): { voiceIdleUnloadMinutes: number } => ({ voiceIdleUnloadMinutes: 10 })) }
})

const historyMock = vi.hoisted(() => {
  return { add: vi.fn<(params: { text: string; voice: string }) => HistoryEntry[]>() }
})

const selectionMock = vi.hoisted(() => {
  return { grab: vi.fn<() => Promise<string>>() }
})

vi.mock('electron', () => ({
  app: {
    getAppPath: vi.fn((): string => '/tmp/text-lantern-test'),
    getPath: vi.fn((): string => '/tmp/text-lantern-test'),
    isPackaged: false,
  },
}))

vi.mock('#src/main/lib/selection', () => {
  return {
    Selection: class {
      grab(): Promise<string> {
        return selectionMock.grab()
      }
    },
    SelectionPermissionError: class SelectionPermissionError extends Error {
      missingMacPermissions: MacPermission[]

      constructor(params: { message: string; missingMacPermissions: MacPermission[] }) {
        super(params.message)
        this.missingMacPermissions = params.missingMacPermissions
      }
    },
  }
})

vi.mock('#src/main/lib/tts/provider-registry', () => {
  return { ttsProviderRegistrySingleton: () => registryMock }
})

vi.mock('#src/main/dal/settings-dal', () => {
  return { settingsDalSingleton: () => settingsMock }
})

vi.mock('#src/main/dal/history-dal', () => {
  return { historyDalSingleton: () => historyMock }
})

const { SelectionPermissionError } = await import('#src/main/lib/selection')
const { TtsService } = await import('#src/main/business/service/tts-service')
const { constant } = await import('#src/main/util/constants')

type TtsServiceInstance = InstanceType<typeof TtsService>

type SynthesizeParams = { onChunk: (chunk: Buffer) => void; speed: number; text: string; voice: string }

type FakeProvider = {
  cancelActive: Mock<() => Promise<void>>
  dispose: Mock<() => void>
  ensureReadyForVoice: Mock<(params: { voice: string }) => Promise<{ sampleRate: number }>>
  hasDownloadableVoices: boolean
  hasVoiceModelFiles: Mock<(params: { voice: string }) => boolean>
  prepareVoice: Mock<(params: { speed: number; voice: string }) => void>
  provider: TtsProvider
  synthesize: Mock<(params: SynthesizeParams) => Promise<void>>
}

const SERBIAN_CYRILLIC =
  'Данас је леп дан и сунце сија над Београдом. Волим да читам књиге уз кафу ујутру и вечери, када је тихо.'
const ENGLISH =
  'Today is a fine day and the sun is shining over the city. I like to read books in the quiet of the morning.'

const audioFrame = (): Buffer => {
  return Buffer.alloc(constant().tts.audioFrameBytes)
}

const createProvider = (overrides: Partial<FakeProvider> = {}): FakeProvider => {
  return {
    cancelActive: vi.fn((): Promise<void> => Promise.resolve()),
    dispose: vi.fn(),
    ensureReadyForVoice: vi.fn((): Promise<{ sampleRate: number }> => Promise.resolve({ sampleRate: 22050 })),
    hasDownloadableVoices: false,
    hasVoiceModelFiles: vi.fn((): boolean => true),
    prepareVoice: vi.fn(),
    provider: TtsProvider.MACOS,
    synthesize: vi.fn((params: SynthesizeParams): Promise<void> => {
      params.onChunk(audioFrame())

      return Promise.resolve()
    }),
    ...overrides,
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

const createSettings = (
  params: {
    binding?: LanguageBinding
    bindings?: LanguageBinding[]
    fallbackLang?: string
    maxChars?: number
    rate?: number
  } = {},
): Settings => {
  return {
    autoShortcut: '',
    fallbackLang: params.fallbackLang ?? '',
    historyLimit: 5,
    languageBindings: params.bindings ?? [params.binding ?? createBinding()],
    loadingBleepDelayMs: 1000,
    rate: params.rate ?? 1,
    schemaVersion: 5,
    shouldBleepWhileLoadingModel: true,
    shouldCloseToTray: false,
    shouldStartHidden: true,
    stopShortcut: '',
    textPreprocessing: {
      droppedBracketTypes: [BracketType.ROUND, BracketType.SQUARE, BracketType.CURLY],
      isEnabled: true,
      isEnabledByStrategy: {
        CAP_CHARACTERS: true,
        DROP_BRACKET_CHARACTERS: true,
        FORMAT_NUMBERS: false,
        SHORTEN_LONG_PATHS: false,
        SPEAK_TAGS: false,
        SPLIT_CAMEL_CASE: false,
        STRIP_BRACKET_CONTENT: false,
        STRIP_CITATIONS: true,
        STRIP_CODE_BLOCKS: true,
        STRIP_DECORATIONS: true,
        STRIP_EMAILS: true,
        STRIP_IMAGES: true,
        STRIP_INLINE_CODE: true,
        STRIP_LIST_MARKERS: true,
        STRIP_TAGS: true,
        STRIP_URL_PREFIXES: true,
        TERMINATE_LINES: true,
        TIDY_WHITESPACE: true,
        UNWRAP_LINKS: true,
      },
      longPathSegmentKeepCount: 2,
      maxChars: params.maxChars ?? 6000,
      shouldKeepImageAltText: true,
      strippedBracketTypes: [BracketType.ROUND, BracketType.SQUARE, BracketType.CURLY],
    },
    theme: 'system',
    voiceIdleUnloadMinutes: 10,
  }
}

type TextPreprocessingPatch = Partial<Omit<TextPreprocessing, 'isEnabledByStrategy'>> & {
  isEnabledByStrategy?: Partial<Record<TextPreprocessingStrategy, boolean>>
}

const withPreprocessing = (settings: Settings, patch: TextPreprocessingPatch): Settings => {
  const { textPreprocessing } = settings

  return {
    ...settings,
    textPreprocessing: {
      ...textPreprocessing,
      ...patch,
      isEnabledByStrategy: { ...textPreprocessing.isEnabledByStrategy, ...(patch.isEnabledByStrategy ?? {}) },
    },
  }
}

const waitForTimerTurn = async (): Promise<void> => {
  await new Promise<void>((resolve) => {
    setTimeout(resolve)
  })
}

const flushPendingWork = async (): Promise<void> => {
  await waitForTimerTurn()
  await waitForTimerTurn()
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

type AudioStart = { runId: number; sampleRate: number; voice: string }

const recordAudioEvents = (
  service: TtsServiceInstance,
): { audioEnds: number; chunks: Buffer[]; starts: AudioStart[] } => {
  const events = { audioEnds: 0, chunks: [] as Buffer[], starts: [] as AudioStart[] }
  service.events.on('audioStart', (payload: AudioStart) => {
    events.starts.push(payload)
  })
  service.events.on('audioChunk', (chunk: Buffer) => {
    events.chunks.push(chunk)
  })
  service.events.on('audioEnd', () => {
    events.audioEnds += 1
  })

  return events
}

describe('TtsService.speak', () => {
  let provider: FakeProvider

  let service: TtsServiceInstance

  beforeEach(() => {
    provider = createProvider()
    registryMock.providerFor.mockImplementation(() => {
      return provider
    })
    selectionMock.grab.mockResolvedValue('')
    service = new TtsService()
    service.markPlayerReady()
  })

  it('cleans the text, streams it and stays READING until the playback reports the end of that run', async () => {
    const statuses = recordStatuses(service)
    const audio = recordAudioEvents(service)

    await service.speak({
      lang: 'en',
      settings: createSettings(),
      shouldSkipHistory: true,
      text: '  Visit https://example.com now.  ',
    })

    expect(provider.synthesize).toHaveBeenCalledWith({
      onChunk: expect.any(Function),
      speed: 1,
      text: 'Visit example.com now.',
      voice: 'MACOS/Samantha',
    })
    expect(statesOf(statuses)).toEqual([TtsState.IDLE, TtsState.LISTENING, TtsState.SYNTHESIZING, TtsState.READING])
    expect(statuses[2]).toEqual({ state: TtsState.SYNTHESIZING, voice: 'MACOS/Samantha' })
    expect(statuses[3]).toEqual({ state: TtsState.READING, voice: 'MACOS/Samantha' })
    expect(audio.starts).toEqual([{ runId: 1, sampleRate: 22050, voice: 'MACOS/Samantha' }])
    expect(audio.chunks).toEqual([audioFrame()])
    expect(audio.audioEnds).toBe(1)
    expect(service.isReading()).toBe(false)

    service.playbackEnded({ runId: 1 })

    expect(statesOf(statuses)).toEqual([
      TtsState.IDLE,
      TtsState.LISTENING,
      TtsState.SYNTHESIZING,
      TtsState.READING,
      TtsState.IDLE,
    ])
  })

  it('ignores a playback end that belongs to an earlier run', async () => {
    const statuses = recordStatuses(service)
    const audio = recordAudioEvents(service)
    const settings = createSettings()

    await service.speak({ lang: 'en', settings, shouldSkipHistory: true, text: 'First.' })
    const firstRunId = audio.starts[0]?.runId ?? 0
    await service.speak({ lang: 'en', settings, shouldSkipHistory: true, text: 'Second.' })
    const secondRunId = audio.starts[1]?.runId ?? 0
    const statusesBeforeLateEnd = statuses.length

    service.playbackEnded({ runId: firstRunId })

    expect(statuses).toHaveLength(statusesBeforeLateEnd)
    expect(service.getStatus()).toEqual({ state: TtsState.READING, voice: 'MACOS/Samantha' })

    service.playbackEnded({ runId: secondRunId })

    expect(statuses).toHaveLength(statusesBeforeLateEnd + 1)
    expect(service.getStatus()).toEqual({ state: TtsState.IDLE })
  })

  it('passes the per-language speed override instead of the global speed', async () => {
    await service.speak({
      lang: 'en',
      settings: createSettings({ binding: createBinding({ rateOverride: 1.5, shouldOverrideRate: true }), rate: 2 }),
      shouldSkipHistory: true,
      text: 'Hello.',
    })

    expect(provider.synthesize).toHaveBeenCalledWith(expect.objectContaining({ speed: 1.5 }))
  })

  it('passes the global speed when the language has no override', async () => {
    await service.speak({ lang: 'en', settings: createSettings({ rate: 2 }), shouldSkipHistory: true, text: 'Hello.' })

    expect(provider.synthesize).toHaveBeenCalledWith(expect.objectContaining({ speed: 2 }))
  })

  it('caps the text to the configured character limit', async () => {
    await service.speak({
      lang: 'en',
      settings: createSettings({ maxChars: 5 }),
      shouldSkipHistory: true,
      text: 'Hello world',
    })

    expect(provider.synthesize).toHaveBeenCalledWith(expect.objectContaining({ text: 'Hello …' }))
  })

  it('goes back to IDLE without speaking when the selection holds no text', async () => {
    const statuses = recordStatuses(service)

    await service.speak({ lang: 'en', settings: createSettings(), shouldSkipHistory: true, text: '   ' })

    expect(provider.synthesize).not.toHaveBeenCalled()
    expect(statesOf(statuses)).toEqual([TtsState.IDLE, TtsState.LISTENING, TtsState.IDLE])
  })

  it('reads the selection when no text is given', async () => {
    selectionMock.grab.mockResolvedValue('  newly selected text  ')

    await service.speak({ lang: 'en', settings: createSettings(), shouldSkipHistory: true })

    expect(provider.synthesize).toHaveBeenCalledWith(expect.objectContaining({ text: 'newly selected text.' }))
  })

  it('reads a copied web page heading and list as separate sentences', async () => {
    selectionMock.grab.mockResolvedValue(
      'Why choose us\n\nOur product is fast and reliable\n\n\u2022 First benefit here\n\u2022 Second benefit here',
    )

    await service.speak({ lang: 'en', settings: createSettings(), shouldSkipHistory: true })

    expect(provider.synthesize).toHaveBeenCalledWith(
      expect.objectContaining({
        text: 'Why choose us.\n\nOur product is fast and reliable.\n\nFirst benefit here.\nSecond benefit here.',
      }),
    )
  })

  it('reports ERROR with the provider message when the voice cannot be made ready', async () => {
    provider.ensureReadyForVoice.mockRejectedValue(new Error('Voice "Samantha" is not installed on this Mac.'))
    const statuses = recordStatuses(service)

    await service.speak({ lang: 'en', settings: createSettings(), shouldSkipHistory: true, text: 'Hello.' })

    expect(statesOf(statuses)).toEqual([TtsState.IDLE, TtsState.LISTENING, TtsState.SYNTHESIZING, TtsState.ERROR])
    expect(statuses.at(-1)).toEqual({
      error: 'Voice "Samantha" is not installed on this Mac.',
      state: TtsState.ERROR,
    })
    expect(provider.synthesize).not.toHaveBeenCalled()
    expect(service.isReading()).toBe(false)
  })

  it('reports ERROR with the provider message when synthesis fails', async () => {
    provider.synthesize.mockRejectedValue(new Error('macOS could not speak the text. no audio device'))
    const statuses = recordStatuses(service)

    await service.speak({ lang: 'en', settings: createSettings(), shouldSkipHistory: true, text: 'Hello.' })

    expect(statesOf(statuses)).toEqual([TtsState.IDLE, TtsState.LISTENING, TtsState.SYNTHESIZING, TtsState.ERROR])
    expect(statuses.at(-1)).toEqual({
      error: 'macOS could not speak the text. no audio device',
      state: TtsState.ERROR,
    })
  })

  it('reports ERROR when the provider produces no audio', async () => {
    provider.synthesize.mockResolvedValue(undefined)
    const statuses = recordStatuses(service)

    await service.speak({ lang: 'en', settings: createSettings(), shouldSkipHistory: true, text: 'Hello.' })

    expect(statuses.at(-1)).toEqual({ error: 'MACOS produced no audio.', state: TtsState.ERROR })
  })

  it('reports a downloadable voice that is not downloaded', async () => {
    provider.hasDownloadableVoices = true
    provider.hasVoiceModelFiles.mockReturnValue(false)
    const statuses = recordStatuses(service)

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

  it('never asks for model files of a provider whose voices are installed by the system', async () => {
    provider.hasVoiceModelFiles.mockReturnValue(false)

    await service.speak({ lang: 'en', settings: createSettings(), shouldSkipHistory: true, text: 'Hello.' })

    expect(provider.hasVoiceModelFiles).not.toHaveBeenCalled()
    expect(provider.synthesize).toHaveBeenCalledTimes(1)
  })

  it('reports ERROR instead of streaming while the window that plays the audio is not ready', async () => {
    const notReadyService = new TtsService()
    const statuses = recordStatuses(notReadyService)

    await notReadyService.speak({ lang: 'en', settings: createSettings(), shouldSkipHistory: true, text: 'Hello.' })

    expect(provider.synthesize).not.toHaveBeenCalled()
    expect(provider.ensureReadyForVoice).not.toHaveBeenCalled()
    expect(statesOf(statuses)).toEqual([TtsState.IDLE, TtsState.LISTENING, TtsState.SYNTHESIZING, TtsState.ERROR])
    expect(statuses.at(-1)).toEqual({
      error: 'The window that plays the audio is not ready yet. Try again in a moment.',
      state: TtsState.ERROR,
    })
    expect(notReadyService.isReading()).toBe(false)
  })

  it('streams again once the window that plays the audio reports that it is ready', async () => {
    const lateService = new TtsService()
    const statuses = recordStatuses(lateService)
    await lateService.speak({ lang: 'en', settings: createSettings(), shouldSkipHistory: true, text: 'Hello.' })

    lateService.markPlayerReady()
    await lateService.speak({ lang: 'en', settings: createSettings(), shouldSkipHistory: true, text: 'Hello.' })

    expect(provider.synthesize).toHaveBeenCalledTimes(1)
    expect(statesOf(statuses).slice(-4)).toEqual([
      TtsState.IDLE,
      TtsState.LISTENING,
      TtsState.SYNTHESIZING,
      TtsState.READING,
    ])
  })

  it('reports ERROR when no language is set up', async () => {
    const statuses = recordStatuses(service)

    await service.speak({
      lang: 'en',
      settings: createSettings({ bindings: [] }),
      shouldSkipHistory: true,
      text: 'Hello.',
    })

    expect(statuses.at(-1)).toEqual({
      error: 'No language is set up yet. Open Settings → Languages.',
      state: TtsState.ERROR,
    })
  })

  it('reports the missing permissions when the selection cannot be copied', async () => {
    selectionMock.grab.mockRejectedValue(
      new SelectionPermissionError({
        message: 'Text Lantern is not allowed to copy the selection.',
        missingMacPermissions: [MacPermission.ACCESSIBILITY],
      }),
    )
    const statuses = recordStatuses(service)

    await service.speak({ lang: 'en', settings: createSettings(), shouldSkipHistory: true })

    expect(statuses.at(-1)).toEqual({
      error: 'Text Lantern is not allowed to copy the selection.',
      missingMacPermissions: [MacPermission.ACCESSIBILITY],
      state: TtsState.ERROR,
    })
    expect(provider.synthesize).not.toHaveBeenCalled()
  })

  it('reports any other failure to read the selection with its message', async () => {
    selectionMock.grab.mockRejectedValue(new Error('Text Lantern could not copy the selection. boom'))
    const statuses = recordStatuses(service)

    await service.speak({ lang: 'en', settings: createSettings(), shouldSkipHistory: true })

    expect(statuses.at(-1)).toEqual({
      error: 'Text Lantern could not copy the selection. boom',
      state: TtsState.ERROR,
    })
  })

  it('gives up quietly when Stop supersedes it while the selection is being read', async () => {
    let finishGrab: (text: string) => void = () => undefined
    selectionMock.grab.mockReturnValue(
      new Promise<string>((resolve) => {
        finishGrab = resolve
      }),
    )
    const statuses = recordStatuses(service)
    const speaking = service.speak({ lang: 'en', settings: createSettings(), shouldSkipHistory: true })
    await flushPendingWork()

    await service.stop()
    finishGrab('Hello.')
    await speaking

    expect(statesOf(statuses)).toEqual([TtsState.IDLE, TtsState.LISTENING, TtsState.IDLE])
    expect(provider.synthesize).not.toHaveBeenCalled()
  })

  it('cancels the provider on stop and ignores audio that arrives afterwards', async () => {
    const onChunkCallbacks: ((chunk: Buffer) => void)[] = []
    provider.synthesize.mockImplementation((params: SynthesizeParams): Promise<void> => {
      onChunkCallbacks.push(params.onChunk)

      return new Promise<void>(() => undefined)
    })
    const statuses = recordStatuses(service)
    const speaking = service.speak({
      lang: 'en',
      settings: createSettings(),
      shouldSkipHistory: true,
      text: 'A long text that is still being spoken.',
    })
    await flushPendingWork()

    expect(service.isReading()).toBe(true)

    await service.stop()

    expect(provider.cancelActive).toHaveBeenCalledTimes(1)
    expect(service.isReading()).toBe(false)

    onChunkCallbacks[0]?.(audioFrame())

    expect(statesOf(statuses)).toEqual([TtsState.IDLE, TtsState.LISTENING, TtsState.SYNTHESIZING, TtsState.IDLE])

    void speaking
  })
})

describe('TtsService.speak preprocessing', () => {
  let provider: FakeProvider

  let service: TtsServiceInstance

  beforeEach(() => {
    provider = createProvider()
    registryMock.providerFor.mockImplementation(() => {
      return provider
    })
    selectionMock.grab.mockResolvedValue('')
    service = new TtsService()
    service.markPlayerReady()
  })

  it('keeps a dotted number that the old cleaner mistook for a domain', async () => {
    await service.speak({
      lang: 'en',
      settings: createSettings(),
      shouldSkipHistory: true,
      text: 'Pi is about 3.14 today.',
    })

    expect(provider.synthesize).toHaveBeenCalledWith(expect.objectContaining({ text: 'Pi is about 3.14 today.' }))
  })

  it('passes the raw text through whole and trimmed while preprocessing is off', async () => {
    const longText = `<b>${'word '.repeat(3995).trim()}https://example.com</b>`
    const settings = withPreprocessing(createSettings(), { isEnabled: false })

    expect(longText).toHaveLength(20000)

    await service.speak({ lang: 'en', settings, shouldSkipHistory: true, text: `  ${longText}  ` })

    expect(provider.synthesize).toHaveBeenCalledWith(expect.objectContaining({ text: longText }))
  })

  it('formats numbers for the language of the voice that reads', async () => {
    const settings = withPreprocessing(
      createSettings({ binding: createBinding({ id: 'sr', langCode: 'sr', voice: 'MACOS/sr_voice' }) }),
      { isEnabledByStrategy: { FORMAT_NUMBERS: true } },
    )

    await service.speak({ lang: 'sr', settings, shouldSkipHistory: true, text: 'Cena je 15,000.00 dinara.' })

    expect(provider.synthesize).toHaveBeenCalledWith(
      expect.objectContaining({ text: 'Cena je 15000,00 dinara.', voice: 'MACOS/sr_voice' }),
    )
  })
})

describe('TtsService.speak preparing the voice', () => {
  let provider: FakeProvider

  let service: TtsServiceInstance

  beforeEach(() => {
    provider = createProvider()
    registryMock.providerFor.mockImplementation(() => {
      return provider
    })
    selectionMock.grab.mockResolvedValue('Hello.')
    service = new TtsService()
    service.markPlayerReady()
  })

  it('prepares the voice of the requested language before the selection is read', async () => {
    const order: string[] = []
    provider.prepareVoice.mockImplementation(() => {
      order.push('prepare')
    })
    selectionMock.grab.mockImplementation(() => {
      order.push('grab')

      return Promise.resolve('Hello.')
    })

    await service.speak({ lang: 'en', settings: createSettings(), shouldSkipHistory: true })

    expect(order).toEqual(['prepare', 'grab'])
    expect(provider.prepareVoice).toHaveBeenCalledWith({ speed: 1, voice: 'MACOS/Samantha' })
  })

  it('shows LISTENING before it prepares the voice or reads the selection, so the tray reacts at once', async () => {
    const order: string[] = []
    service.events.on('status', (status: TtsStatus) => {
      order.push(status.state)
    })
    provider.prepareVoice.mockImplementation(() => {
      order.push('prepare')
    })
    selectionMock.grab.mockImplementation(() => {
      order.push('grab')

      return Promise.resolve('')
    })

    const speaking = service.speak({ lang: 'en', settings: createSettings(), shouldSkipHistory: true })
    await Promise.resolve()

    expect(order).toEqual([TtsState.IDLE, TtsState.LISTENING])

    await speaking

    expect(order).toEqual([TtsState.IDLE, TtsState.LISTENING, 'prepare', 'grab', TtsState.IDLE])
  })

  it('neither prepares the voice nor reads the selection when Stop arrives right after the shortcut', async () => {
    const statuses = recordStatuses(service)

    const speaking = service.speak({ lang: 'en', settings: createSettings(), shouldSkipHistory: true })
    await Promise.resolve()
    await service.stop()
    await speaking

    expect(statesOf(statuses)).toEqual([TtsState.IDLE, TtsState.LISTENING, TtsState.IDLE])
    expect(provider.prepareVoice).not.toHaveBeenCalled()
    expect(selectionMock.grab).not.toHaveBeenCalled()
  })

  it('prepares the voice with the per-language speed override', async () => {
    await service.speak({
      lang: 'en',
      settings: createSettings({ binding: createBinding({ rateOverride: 1.5, shouldOverrideRate: true }), rate: 2 }),
      shouldSkipHistory: true,
      text: 'Hello.',
    })

    expect(provider.prepareVoice).toHaveBeenCalledWith({ speed: 1.5, voice: 'MACOS/Samantha' })
  })

  it('prepares the fallback voice for auto-detect until a language was detected once', async () => {
    const settings = createSettings({
      bindings: [createBinding({ id: 'sr', langCode: 'sr', voice: 'MACOS/sr_voice' })],
      fallbackLang: 'sr',
    })

    await service.speak({ lang: 'auto', settings, shouldSkipHistory: true, text: ENGLISH })

    expect(provider.synthesize).toHaveBeenCalledWith(expect.objectContaining({ voice: 'MACOS/sr_voice' }))
    expect(provider.prepareVoice).toHaveBeenCalledWith({ speed: 1, voice: 'MACOS/sr_voice' })
  })

  it('prepares the voice auto-detect settled on last time', async () => {
    const settings = createSettings({
      bindings: [
        createBinding({ id: 'sr', langCode: 'sr', voice: 'MACOS/sr_voice' }),
        createBinding({ id: 'en', langCode: 'en', voice: 'MACOS/en_voice' }),
      ],
      fallbackLang: 'sr',
    })

    await service.speak({ lang: 'auto', settings, shouldSkipHistory: true, text: ENGLISH })
    expect(provider.prepareVoice).toHaveBeenLastCalledWith({ speed: 1, voice: 'MACOS/sr_voice' })

    await service.speak({ lang: 'auto', settings, shouldSkipHistory: true, text: ENGLISH })

    expect(provider.prepareVoice).toHaveBeenCalledTimes(2)
    expect(provider.prepareVoice).toHaveBeenLastCalledWith({ speed: 1, voice: 'MACOS/en_voice' })
    expect(provider.synthesize).toHaveBeenLastCalledWith(expect.objectContaining({ voice: 'MACOS/en_voice' }))

    await service.speak({ lang: 'auto', settings, shouldSkipHistory: true, text: SERBIAN_CYRILLIC })

    expect(provider.prepareVoice).toHaveBeenLastCalledWith({ speed: 1, voice: 'MACOS/en_voice' })
    expect(provider.synthesize).toHaveBeenLastCalledWith(expect.objectContaining({ voice: 'MACOS/sr_voice' }))
  })

  it('does not prepare anything when no language is set up', async () => {
    await service.speak({
      lang: 'en',
      settings: createSettings({ bindings: [] }),
      shouldSkipHistory: true,
      text: 'Hello.',
    })

    expect(provider.prepareVoice).not.toHaveBeenCalled()
  })

  it('carries on reading when the provider cannot prepare a voice', async () => {
    provider.prepareVoice.mockImplementation(() => {
      throw new Error('cannot prepare')
    })
    const statuses = recordStatuses(service)

    await service.speak({ lang: 'en', settings: createSettings(), shouldSkipHistory: true, text: 'Hello.' })

    expect(statesOf(statuses)).toEqual([TtsState.IDLE, TtsState.LISTENING, TtsState.SYNTHESIZING, TtsState.READING])
  })
})

describe('TtsService.speak while another provider is still cancelling', () => {
  it('returns from Stop at once and lets the next reading wait for the cancellation only before synthesizing', async () => {
    let currentProvider = createProvider()
    registryMock.providerFor.mockImplementation(() => {
      return currentProvider
    })
    selectionMock.grab.mockResolvedValue('')
    const service = new TtsService()
    service.markPlayerReady()
    const statuses = recordStatuses(service)
    currentProvider.synthesize.mockImplementation((): Promise<void> => {
      return new Promise<void>(() => undefined)
    })

    const firstSpeaking = service.speak({
      lang: 'en',
      settings: createSettings(),
      shouldSkipHistory: true,
      text: 'First.',
    })
    await flushPendingWork()
    expect(service.isReading()).toBe(true)

    let finishCancellation: () => void = () => undefined
    currentProvider.cancelActive.mockReturnValue(
      new Promise<void>((resolve) => {
        finishCancellation = resolve
      }),
    )
    const secondProvider = createProvider()
    currentProvider = secondProvider

    const secondSpeaking = service.speak({
      lang: 'en',
      settings: createSettings(),
      shouldSkipHistory: true,
      text: 'Second.',
    })
    await flushPendingWork()

    expect(statesOf(statuses)).toEqual([
      TtsState.IDLE,
      TtsState.LISTENING,
      TtsState.SYNTHESIZING,
      TtsState.IDLE,
      TtsState.LISTENING,
      TtsState.SYNTHESIZING,
    ])
    expect(secondProvider.prepareVoice).toHaveBeenCalledTimes(1)
    expect(secondProvider.ensureReadyForVoice).not.toHaveBeenCalled()

    finishCancellation()
    await secondSpeaking
    await flushPendingWork()

    expect(secondProvider.ensureReadyForVoice).toHaveBeenCalledWith({ voice: 'MACOS/Samantha' })
    expect(secondProvider.synthesize).toHaveBeenCalledTimes(1)

    void firstSpeaking
  })

  it('keeps waiting for the first cancellation when Stop is pressed again inside its grace window', async () => {
    let currentProvider = createProvider()
    registryMock.providerFor.mockImplementation(() => {
      return currentProvider
    })
    const service = new TtsService()
    service.markPlayerReady()
    const firstProvider = currentProvider
    firstProvider.synthesize.mockImplementation((): Promise<void> => {
      return new Promise<void>(() => undefined)
    })
    const firstSpeaking = service.speak({
      lang: 'en',
      settings: createSettings(),
      shouldSkipHistory: true,
      text: 'First.',
    })
    await flushPendingWork()

    let finishCancellation: () => void = () => undefined
    firstProvider.cancelActive.mockReturnValue(
      new Promise<void>((resolve) => {
        finishCancellation = resolve
      }),
    )
    const secondProvider = createProvider()
    currentProvider = secondProvider
    const secondSpeaking = service.speak({
      lang: 'en',
      settings: createSettings(),
      shouldSkipHistory: true,
      text: 'Second.',
    })
    await flushPendingWork()
    expect(firstProvider.cancelActive).toHaveBeenCalledTimes(1)

    await service.stop()
    const thirdProvider = createProvider()
    currentProvider = thirdProvider
    const thirdSpeaking = service.speak({
      lang: 'en',
      settings: createSettings(),
      shouldSkipHistory: true,
      text: 'Third.',
    })
    await flushPendingWork()

    expect(firstProvider.cancelActive).toHaveBeenCalledTimes(1)
    expect(secondProvider.ensureReadyForVoice).not.toHaveBeenCalled()
    expect(thirdProvider.ensureReadyForVoice).not.toHaveBeenCalled()

    finishCancellation()
    await thirdSpeaking
    await secondSpeaking
    await flushPendingWork()

    expect(thirdProvider.ensureReadyForVoice).toHaveBeenCalledTimes(1)
    expect(thirdProvider.synthesize).toHaveBeenCalledTimes(1)
    expect(secondProvider.ensureReadyForVoice).not.toHaveBeenCalled()
    expect(service.getStatus()).toEqual({ state: TtsState.READING, voice: 'MACOS/Samantha' })

    void firstSpeaking
  })
})

describe('TtsService.speak history', () => {
  let provider: FakeProvider

  let service: TtsServiceInstance

  beforeEach(() => {
    provider = createProvider()
    registryMock.providerFor.mockImplementation(() => {
      return provider
    })
    service = new TtsService()
    service.markPlayerReady()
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
    expect(provider.synthesize).toHaveBeenCalledWith(expect.objectContaining({ text: 'Read …' }))
  })

  it('cleans and caps a replayed entry the same way as the original reading, without recording it again', async () => {
    const settings = createSettings({ maxChars: 4 })
    const originalText = 'Read [this](https://example.com) now.'

    await service.speak({ lang: 'en', settings, text: originalText })
    expect(historyMock.add).toHaveBeenCalledWith({ text: originalText, voice: 'MACOS/Samantha' })
    const recorded = historyMock.add.mock.calls[0]?.[0]
    await service.speak({ lang: 'en', settings, shouldSkipHistory: true, text: recorded?.text })

    expect(historyMock.add).toHaveBeenCalledTimes(1)
    expect(provider.synthesize).toHaveBeenNthCalledWith(1, expect.objectContaining({ text: 'Read …' }))
    expect(provider.synthesize).toHaveBeenNthCalledWith(2, expect.objectContaining({ text: 'Read …' }))
  })

  it('does not record a reading that skips the history', async () => {
    await service.speak({ lang: 'en', settings: createSettings(), shouldSkipHistory: true, text: 'Hello.' })

    expect(historyMock.add).not.toHaveBeenCalled()
    expect(provider.synthesize).toHaveBeenCalledWith(expect.objectContaining({ text: 'Hello.' }))
  })

  it('does not record a reading when the cleaner leaves no text', async () => {
    await service.speak({ lang: 'en', settings: createSettings(), text: 'jane@example.com' })

    expect(historyMock.add).not.toHaveBeenCalled()
    expect(provider.synthesize).not.toHaveBeenCalled()
  })
})

describe('TtsService.prewarmVoice', () => {
  it('gets a downloadable voice ready when its model is on disk', async () => {
    const provider = createProvider({ hasDownloadableVoices: true, provider: TtsProvider.PIPER })
    registryMock.providerFor.mockReturnValue(provider)

    await new TtsService().prewarmVoice({ voice: 'PIPER/en_US-lessac-medium' })

    expect(provider.hasVoiceModelFiles).toHaveBeenCalledWith({ voice: 'PIPER/en_US-lessac-medium' })
    expect(provider.ensureReadyForVoice).toHaveBeenCalledWith({ voice: 'PIPER/en_US-lessac-medium' })
  })

  it('skips a downloadable voice whose model is missing', async () => {
    const provider = createProvider({ hasDownloadableVoices: true })
    provider.hasVoiceModelFiles.mockReturnValue(false)
    registryMock.providerFor.mockReturnValue(provider)

    await new TtsService().prewarmVoice({ voice: 'PIPER/en_US-lessac-medium' })

    expect(provider.ensureReadyForVoice).not.toHaveBeenCalled()
  })

  it('skips a provider whose voices the system installs, since there is nothing to warm up', async () => {
    const provider = createProvider()
    registryMock.providerFor.mockReturnValue(provider)

    await new TtsService().prewarmVoice({ voice: 'MACOS/Samantha' })

    expect(provider.hasVoiceModelFiles).not.toHaveBeenCalled()
    expect(provider.ensureReadyForVoice).not.toHaveBeenCalled()
  })

  it('swallows a failure and an empty voice', async () => {
    const provider = createProvider({ hasDownloadableVoices: true })
    provider.ensureReadyForVoice.mockRejectedValue(new Error('boom'))
    registryMock.providerFor.mockReturnValue(provider)
    const service = new TtsService()

    await expect(service.prewarmVoice({ voice: 'PIPER/en_US-lessac-medium' })).resolves.toBeUndefined()
    await expect(service.prewarmVoice({ voice: '' })).resolves.toBeUndefined()
  })
})

describe('TtsService.previewVoice', () => {
  let provider: FakeProvider

  let service: TtsServiceInstance

  beforeEach(() => {
    provider = createProvider()
    registryMock.providerFor.mockImplementation(() => {
      return provider
    })
    service = new TtsService()
    service.markPlayerReady()
  })

  it('streams the sample line with the given voice and speed, without a language binding', async () => {
    const statuses = recordStatuses(service)

    await service.previewVoice({
      settings: { ...createSettings({ rate: 1.2 }), languageBindings: [] },
      voice: 'MACOS/Samantha (English (US))',
    })

    expect(provider.synthesize).toHaveBeenCalledWith({
      onChunk: expect.any(Function),
      speed: 1.2,
      text: 'This is a test for the Mac native voice, Samantha (English (US)).',
      voice: 'MACOS/Samantha (English (US))',
    })
    expect(provider.hasVoiceModelFiles).not.toHaveBeenCalled()
    expect(historyMock.add).not.toHaveBeenCalled()
    expect(statesOf(statuses)).toEqual([TtsState.IDLE, TtsState.SYNTHESIZING, TtsState.READING])
    expect(statuses[2]).toEqual({ state: TtsState.READING, voice: 'MACOS/Samantha (English (US))' })
    expect(service.isReading()).toBe(false)
  })

  it('reports ERROR with the provider message when the voice is not installed', async () => {
    provider.ensureReadyForVoice.mockRejectedValue(new Error('Voice "Karen" is not installed on this Mac.'))
    const statuses = recordStatuses(service)

    await service.previewVoice({ settings: createSettings(), voice: 'MACOS/Karen' })

    expect(statesOf(statuses)).toEqual([TtsState.IDLE, TtsState.SYNTHESIZING, TtsState.ERROR])
    expect(statuses.at(-1)).toEqual({
      error: 'Voice "Karen" is not installed on this Mac.',
      state: TtsState.ERROR,
    })
    expect(provider.synthesize).not.toHaveBeenCalled()
    expect(service.isReading()).toBe(false)
  })

  it('reports ERROR for a voice that has no sample preview', async () => {
    const statuses = recordStatuses(service)

    await service.previewVoice({ settings: createSettings(), voice: 'KOKORO/af_heart' })

    expect(provider.synthesize).not.toHaveBeenCalled()
    expect(statesOf(statuses)).toEqual([TtsState.IDLE, TtsState.ERROR])
    expect(statuses.at(-1)).toEqual({
      error: 'Voice "KOKORO/af_heart" cannot be previewed here. Only macOS voices have a sample preview.',
      state: TtsState.ERROR,
    })
  })

  it('cancels the running sample on stop', async () => {
    provider.synthesize.mockImplementation((): Promise<void> => {
      return new Promise<void>(() => undefined)
    })
    const statuses = recordStatuses(service)

    const previewing = service.previewVoice({ settings: createSettings(), voice: 'MACOS/Samantha' })
    await flushPendingWork()

    expect(service.isReading()).toBe(true)

    await service.stop()

    expect(provider.cancelActive).toHaveBeenCalledTimes(1)
    expect(statesOf(statuses)).toEqual([TtsState.IDLE, TtsState.SYNTHESIZING, TtsState.IDLE])

    void previewing
  })
})

const IDLE_MS = 10 * 60 * 1000

const useIdleMinutes = (minutes: number): void => {
  settingsMock.get.mockReturnValue({ voiceIdleUnloadMinutes: minutes })
}

describe('TtsService idle unload', () => {
  let provider: FakeProvider

  let service: TtsServiceInstance

  let startedRunId: number | undefined

  const finishPlayback = (): void => {
    if (startedRunId !== undefined) {
      service.playbackEnded({ runId: startedRunId })
    }
  }

  const speak = async (): Promise<void> => {
    const speaking = service.speak({ lang: 'en', settings: createSettings(), shouldSkipHistory: true, text: 'Hello.' })
    await vi.advanceTimersByTimeAsync(1)
    await speaking
  }

  const speakToEnd = async (): Promise<void> => {
    await speak()
    finishPlayback()
  }

  beforeEach(() => {
    vi.useFakeTimers()
    useIdleMinutes(10)
    provider = createProvider({ hasDownloadableVoices: true, provider: TtsProvider.PIPER })
    registryMock.providerFor.mockImplementation(() => {
      return provider
    })
    service = new TtsService()
    service.markPlayerReady()
    startedRunId = undefined
    service.events.on('audioStart', ({ runId }: { runId: number }) => {
      startedRunId = runId
    })
  })

  afterEach(() => {
    vi.useRealTimers()
  })

  it('keeps the voices loaded while a long reading still plays, and counts from the end of its playback', async () => {
    provider.synthesize.mockImplementation(({ onChunk }: { onChunk: (chunk: Buffer) => void }) => {
      onChunk(Buffer.alloc(10))

      return Promise.resolve()
    })
    await speak()

    await vi.advanceTimersByTimeAsync(IDLE_MS * 2)
    expect(service.getStatus().state).toBe(TtsState.READING)
    expect(registryMock.disposeDownloadable).not.toHaveBeenCalled()

    finishPlayback()
    await vi.advanceTimersByTimeAsync(IDLE_MS - 1000)
    expect(registryMock.disposeDownloadable).not.toHaveBeenCalled()
    await vi.advanceTimersByTimeAsync(1000)

    expect(registryMock.disposeDownloadable).toHaveBeenCalledTimes(1)
  })

  it('unloads the downloadable voices once the idle time passed after a reading', async () => {
    await speakToEnd()

    await vi.advanceTimersByTimeAsync(IDLE_MS - 1000)
    expect(registryMock.disposeDownloadable).not.toHaveBeenCalled()
    await vi.advanceTimersByTimeAsync(1000)

    expect(registryMock.disposeDownloadable).toHaveBeenCalledTimes(1)
    expect(registryMock.disposeAll).not.toHaveBeenCalled()
  })

  it('restarts the countdown on every reading', async () => {
    await speakToEnd()
    await vi.advanceTimersByTimeAsync(IDLE_MS - 1000)
    await speakToEnd()

    await vi.advanceTimersByTimeAsync(IDLE_MS - 1000)
    expect(registryMock.disposeDownloadable).not.toHaveBeenCalled()
    await vi.advanceTimersByTimeAsync(1000)

    expect(registryMock.disposeDownloadable).toHaveBeenCalledTimes(1)
  })

  it('never unloads while a reading is active, and counts again from its failure', async () => {
    let failSynthesis: (error: Error) => void = () => undefined
    provider.synthesize.mockReturnValue(
      new Promise<void>((_resolve, reject) => {
        failSynthesis = reject
      }),
    )
    await speakToEnd()

    await vi.advanceTimersByTimeAsync(IDLE_MS * 3)
    expect(registryMock.disposeDownloadable).not.toHaveBeenCalled()

    failSynthesis(new Error('boom'))
    await vi.advanceTimersByTimeAsync(IDLE_MS)

    expect(registryMock.disposeDownloadable).toHaveBeenCalledTimes(1)
  })

  it('counts from Stop', async () => {
    provider.synthesize.mockReturnValue(new Promise<void>(() => undefined))
    await speakToEnd()

    await service.stop()
    await vi.advanceTimersByTimeAsync(IDLE_MS)

    expect(registryMock.disposeDownloadable).toHaveBeenCalledTimes(1)
  })

  it('counts from the end of a prewarm, so an unused voice is unloaded too', async () => {
    await service.prewarmVoice({ voice: 'PIPER/en_US-lessac-medium' })

    await vi.advanceTimersByTimeAsync(IDLE_MS)

    expect(registryMock.disposeDownloadable).toHaveBeenCalledTimes(1)
  })

  it('never unloads while a prewarm is running', async () => {
    let finishPrewarm: () => void = () => undefined
    provider.ensureReadyForVoice.mockReturnValue(
      new Promise((resolve) => {
        finishPrewarm = (): void => {
          resolve({ sampleRate: 22050 })
        }
      }),
    )
    await service.stop()
    const prewarming = service.prewarmVoice({ voice: 'PIPER/en_US-lessac-medium' })

    await vi.advanceTimersByTimeAsync(IDLE_MS * 2)
    expect(registryMock.disposeDownloadable).not.toHaveBeenCalled()

    finishPrewarm()
    await prewarming
    await vi.advanceTimersByTimeAsync(IDLE_MS)

    expect(registryMock.disposeDownloadable).toHaveBeenCalledTimes(1)
  })

  it('never unloads while the setting is 0', async () => {
    useIdleMinutes(0)
    await speakToEnd()

    await vi.advanceTimersByTimeAsync(IDLE_MS * 100)

    expect(registryMock.disposeDownloadable).not.toHaveBeenCalled()
  })

  it('does not postpone the unload when the settings change but the minutes do not', async () => {
    await speakToEnd()
    await vi.advanceTimersByTimeAsync(IDLE_MS - 1000)

    service.syncIdleUnloadSetting()
    await vi.advanceTimersByTimeAsync(1000)

    expect(registryMock.disposeDownloadable).toHaveBeenCalledTimes(1)
  })

  it('counts with the new minutes once they change', async () => {
    await speakToEnd()

    useIdleMinutes(30)
    service.syncIdleUnloadSetting()
    await vi.advanceTimersByTimeAsync(IDLE_MS * 3 - 1000)
    expect(registryMock.disposeDownloadable).not.toHaveBeenCalled()
    await vi.advanceTimersByTimeAsync(1000)

    expect(registryMock.disposeDownloadable).toHaveBeenCalledTimes(1)
  })

  it('drops the countdown on dispose and does not start it again', async () => {
    await speakToEnd()

    service.dispose()
    await service.stop()
    await vi.advanceTimersByTimeAsync(IDLE_MS * 2)

    expect(registryMock.disposeDownloadable).not.toHaveBeenCalled()
  })
})

describe('TtsService audio frames', () => {
  const streamChunks = async (lengths: number[]): Promise<{ sent: Buffer[]; source: Buffer }> => {
    const source = Buffer.from(
      Array.from(
        {
          length: lengths.reduce((total, length) => {
            return total + length
          }, 0),
        },
        (_value, index) => {
          return index % 251
        },
      ),
    )
    const provider = createProvider({
      synthesize: vi.fn((params: SynthesizeParams): Promise<void> => {
        lengths.reduce((offset, length) => {
          params.onChunk(source.subarray(offset, offset + length))

          return offset + length
        }, 0)

        return Promise.resolve()
      }),
    })
    registryMock.providerFor.mockReturnValue(provider)
    const service = new TtsService()
    service.markPlayerReady()
    const audio = recordAudioEvents(service)

    await service.speak({ lang: 'en', settings: createSettings(), shouldSkipHistory: true, text: 'Hello.' })

    return { sent: audio.chunks, source }
  }

  it.each([
    { expected: [16384, 16384, 8192, 100], lengths: [41060] },
    { expected: [8192, 4096, 1], lengths: [10000, 2289] },
    { expected: [4096, 904], lengths: [1000, 4000] },
    { expected: [4095], lengths: [4095] },
  ])('sends $lengths as frames of $expected bytes without changing them', async ({ expected, lengths }) => {
    const { sent, source } = await streamChunks(lengths)

    expect(
      sent.map((frame) => {
        return frame.length
      }),
    ).toEqual(expected)
    expect(Buffer.concat(sent).equals(source)).toBe(true)
  })
})
