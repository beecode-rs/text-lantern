// Supplements: no config-backup-service.contract.yaml exists for this module on purpose.
// Covers: how config backups treat macOS system voices: the voice id validation accepts their names (spaces,
// parentheses, accented letters) but still rejects path segments, the export leaves them out of the downloadable
// voice inventory, an import never tries to download one, and the "supported macOS voice languages" setting is
// restored only as a list of strings. It also covers text preprocessing in a backup: the export carries it under
// backup schema version 2, a newer backup is refused, a v2 backup restores every switch and parameter, and the
// legacy cleaning fields of a v1 backup are mapped. This is a Vitest fallback because contract yaml cannot express
// it: the service transitively imports `electron` (`#src/main/util/constants` reads `app.isPackaged` during module
// evaluation), and contract mocks intercept unit calls, not module-load property reads on an npm package.
// Protected members are exposed through a test subclass; the voice catalogue and the download engines are
// replaced, so nothing is read from disk or downloaded. The voice idle unload time is restored only as one of the
// selectable values.
import { describe, expect, it, vi } from 'vitest'

import {
  BracketType,
  type Settings,
  type TextPreprocessing,
  type Voice,
  TextPreprocessingStrategy,
  TtsProvider,
} from '#src/shared/types'

const enginesMock = vi.hoisted(() => {
  return {
    kokoroDownloadVoice: vi.fn((): Promise<void> => Promise.resolve()),
    piperDownloadVoice: vi.fn((): Promise<void> => Promise.resolve()),
  }
})

const voiceModelDalMock = vi.hoisted(() => {
  return { listVoices: vi.fn((): Voice[] => []) }
})

vi.mock('electron', () => ({
  app: {
    getAppPath: vi.fn((): string => '/tmp/text-lantern-test'),
    getPath: vi.fn((): string => '/tmp/text-lantern-test'),
    isPackaged: false,
  },
}))

vi.mock('#src/main/dal/voice-model-dal', () => {
  return { voiceModelDalSingleton: () => voiceModelDalMock }
})

vi.mock('#src/main/lib/piper/engine', () => {
  return { piperEngineSingleton: () => ({ downloadVoice: enginesMock.piperDownloadVoice }) }
})

vi.mock('#src/main/lib/kokoro/engine', () => {
  return { kokoroEngineSingleton: () => ({ downloadVoice: enginesMock.kokoroDownloadVoice }) }
})

const { ConfigBackupService } = await import('#src/main/business/service/config-backup-service')
const { constant } = await import('#src/main/util/constants')

type ParsedBackup = ReturnType<InstanceType<typeof ConfigBackupService>['_parseBackup']>

class TestConfigBackupService extends ConfigBackupService {
  buildBackupForTest() {
    return this._buildBackup()
  }

  downloadVoiceForTest(params: { voiceId: string }): Promise<void> {
    return this._downloadVoice({ ...params, onProgress: () => undefined })
  }

  parseBackupForTest(params: { raw: string }): ParsedBackup {
    return this._parseBackup(params)
  }

  settingsPatchFromBackupForTest(params: { settings: Record<string, unknown> }): Partial<Settings> {
    return this._settingsPatchFromBackup(params)
  }

  voicesFromParsedForTest(params: { value: unknown }): string[] {
    return this._voicesFromParsed(params)
  }
}

const backupRawWith = (params: { schemaVersion?: number; settings?: unknown; voices: unknown }): string => {
  return JSON.stringify({
    app: constant().configBackup.appIdentifier,
    exportedAt: 0,
    schemaVersion: params.schemaVersion ?? constant().configBackup.currentSchemaVersion,
    settings: params.settings ?? {},
    voices: params.voices,
  })
}

const patchFrom = (settings: Record<string, unknown>): Partial<Settings> => {
  return new TestConfigBackupService().settingsPatchFromBackupForTest({ settings })
}

const FLIPPED_TEXT_PREPROCESSING: TextPreprocessing = {
  droppedBracketTypes: [BracketType.ANGLE],
  isEnabled: false,
  isEnabledByStrategy: {
    [TextPreprocessingStrategy.CAP_CHARACTERS]: false,
    [TextPreprocessingStrategy.DROP_BRACKET_CHARACTERS]: false,
    [TextPreprocessingStrategy.FORMAT_NUMBERS]: true,
    [TextPreprocessingStrategy.SHORTEN_LONG_PATHS]: true,
    [TextPreprocessingStrategy.SPEAK_TAGS]: true,
    [TextPreprocessingStrategy.SPLIT_CAMEL_CASE]: true,
    [TextPreprocessingStrategy.STRIP_BRACKET_CONTENT]: true,
    [TextPreprocessingStrategy.STRIP_CITATIONS]: false,
    [TextPreprocessingStrategy.STRIP_CODE_BLOCKS]: false,
    [TextPreprocessingStrategy.STRIP_DECORATIONS]: false,
    [TextPreprocessingStrategy.STRIP_EMAILS]: false,
    [TextPreprocessingStrategy.STRIP_IMAGES]: false,
    [TextPreprocessingStrategy.STRIP_INLINE_CODE]: false,
    [TextPreprocessingStrategy.STRIP_LIST_MARKERS]: false,
    [TextPreprocessingStrategy.STRIP_TAGS]: false,
    [TextPreprocessingStrategy.STRIP_URL_PREFIXES]: false,
    [TextPreprocessingStrategy.TERMINATE_LINES]: false,
    [TextPreprocessingStrategy.TIDY_WHITESPACE]: false,
    [TextPreprocessingStrategy.UNWRAP_LINKS]: false,
  },
  longPathSegmentKeepCount: 4,
  maxChars: 1234,
  shouldKeepImageAltText: false,
  strippedBracketTypes: [BracketType.SQUARE, BracketType.CURLY, BracketType.ANGLE],
}

describe('ConfigBackupService voice id validation', () => {
  it('accepts macOS voice names with spaces, parentheses and accented letters', () => {
    const voices = ['PIPER/en_US-lessac-medium', 'MACOS/Samantha', 'MACOS/Eddy (English (US))', 'MACOS/Amélie']

    expect(new TestConfigBackupService().parseBackupForTest({ raw: backupRawWith({ voices }) }).voices).toEqual(voices)
  })

  it('still rejects a voice id that carries a path segment', () => {
    expect(() => {
      return new TestConfigBackupService().voicesFromParsedForTest({ value: ['MACOS/../../etc/passwd'] })
    }).toThrow('The backup contains an invalid voice id.')

    expect(() => {
      return new TestConfigBackupService().voicesFromParsedForTest({ value: ['MACOS/..'] })
    }).toThrow('The backup contains an invalid voice id.')
  })

  it('still rejects a voices field that is not an array', () => {
    expect(() => {
      return new TestConfigBackupService().voicesFromParsedForTest({ value: 'MACOS/Samantha' })
    }).toThrow('The backup contains an invalid voice id.')
  })
})

describe('ConfigBackupService._downloadVoice', () => {
  it('refuses to download a macOS system voice instead of asking an engine for it', async () => {
    await expect(new TestConfigBackupService().downloadVoiceForTest({ voiceId: 'MACOS/Samantha' })).rejects.toThrow(
      'Voice "MACOS/Samantha" is a macOS system voice and cannot be downloaded here.',
    )

    expect(enginesMock.piperDownloadVoice).not.toHaveBeenCalled()
    expect(enginesMock.kokoroDownloadVoice).not.toHaveBeenCalled()
  })

  it('still routes downloadable voices to their engine', async () => {
    const service = new TestConfigBackupService()

    await service.downloadVoiceForTest({ voiceId: 'KOKORO/af_heart' })
    await service.downloadVoiceForTest({ voiceId: 'PIPER/en_US-lessac-medium' })

    expect(enginesMock.kokoroDownloadVoice).toHaveBeenCalledWith(expect.objectContaining({ voiceId: 'af_heart' }))
    expect(enginesMock.piperDownloadVoice).toHaveBeenCalledWith(
      expect.objectContaining({ name: 'en_US-lessac-medium' }),
    )
  })
})

describe('ConfigBackupService._buildBackup', () => {
  it('leaves macOS system voices out of the downloadable voice inventory', () => {
    const macOsVoice = (name: string): Voice => {
      return {
        hasJson: true,
        isInUse: false,
        isSystemVoice: false,
        lang: 'en',
        locale: 'en_US',
        name,
        provider: TtsProvider.MACOS,
        sizeBytes: 0,
      }
    }
    const kokoroVoice: Voice = {
      hasJson: true,
      isInUse: true,
      lang: 'en',
      name: 'af_heart',
      provider: TtsProvider.KOKORO,
      sizeBytes: 92361116,
    }
    voiceModelDalMock.listVoices.mockReturnValue([macOsVoice('Karen'), kokoroVoice, macOsVoice('Samantha')])

    const backup = new TestConfigBackupService().buildBackupForTest()

    expect(backup.voices).toEqual(['KOKORO/af_heart'])
  })
})

describe('ConfigBackupService._settingsPatchFromBackup macOS voice languages', () => {
  it('restores the supported macOS voice languages from a backup', () => {
    const patch = new TestConfigBackupService().settingsPatchFromBackupForTest({
      settings: { macOsVoiceLanguages: ['en', 'sr'] },
    })

    expect(patch).toEqual({ macOsVoiceLanguages: ['en', 'sr'] })
  })

  it('restores an empty list, which means that no language is selected', () => {
    const patch = new TestConfigBackupService().settingsPatchFromBackupForTest({
      settings: { macOsVoiceLanguages: [] },
    })

    expect(patch).toEqual({ macOsVoiceLanguages: [] })
  })

  it('keeps only the string entries of the list', () => {
    const patch = new TestConfigBackupService().settingsPatchFromBackupForTest({
      settings: { macOsVoiceLanguages: ['en', 3, null, 'fr'] },
    })

    expect(patch).toEqual({ macOsVoiceLanguages: ['en', 'fr'] })
  })

  it('leaves the setting alone when the backup holds no list', () => {
    expect(
      new TestConfigBackupService().settingsPatchFromBackupForTest({ settings: { macOsVoiceLanguages: 'en' } }),
    ).toEqual({})

    expect(new TestConfigBackupService().settingsPatchFromBackupForTest({ settings: {} })).toEqual({})
  })
})

describe('ConfigBackupService._settingsPatchFromBackup voice idle unload', () => {
  it('restores a selectable value, including 0 for never unload', () => {
    expect(patchFrom({ voiceIdleUnloadMinutes: 30 })).toEqual({ voiceIdleUnloadMinutes: 30 })
    expect(patchFrom({ voiceIdleUnloadMinutes: 0 })).toEqual({ voiceIdleUnloadMinutes: 0 })
  })

  it('ignores a value that is not offered or not a number', () => {
    expect(patchFrom({ voiceIdleUnloadMinutes: 7 })).toEqual({})
    expect(patchFrom({ voiceIdleUnloadMinutes: '30' })).toEqual({})
    expect(patchFrom({ voiceIdleUnloadMinutes: null })).toEqual({})
  })
})

describe('ConfigBackupService text preprocessing', () => {
  it('exports the current text preprocessing under backup schema version 2', () => {
    const backup = new TestConfigBackupService().buildBackupForTest()

    expect(backup.schemaVersion).toBe(2)
    expect(backup.settings.textPreprocessing).toEqual(constant().settings.defaultSettings.textPreprocessing)
  })

  it('restores every switch and parameter from a v2 backup', () => {
    const service = new TestConfigBackupService()
    const exported = service.buildBackupForTest()
    const raw = JSON.stringify({
      ...exported,
      settings: { textPreprocessing: FLIPPED_TEXT_PREPROCESSING },
    })
    const { settings } = service.parseBackupForTest({ raw })

    expect(patchFrom(settings).textPreprocessing).toEqual(FLIPPED_TEXT_PREPROCESSING)
  })

  it('falls back to the defaults for wrong types in a v2 backup', () => {
    const patch = patchFrom({
      textPreprocessing: {
        droppedBracketTypes: 'all',
        isEnabled: 'yes',
        isEnabledByStrategy: { STRIP_TAGS: 'no' },
        longPathSegmentKeepCount: 'two',
        maxChars: 'many',
        strippedBracketTypes: ['NOPE', 3],
      },
    })

    expect(patch.textPreprocessing).toEqual(constant().settings.defaultSettings.textPreprocessing)
  })

  it('maps the legacy cleaning fields of a v1 backup', () => {
    const raw = backupRawWith({
      schemaVersion: 1,
      settings: { maxChars: 1000, schemaVersion: 4, shouldCleanText: false, shouldStripBrackets: true },
      voices: [],
    })
    const { settings } = new TestConfigBackupService().parseBackupForTest({ raw })
    const textPreprocessing = patchFrom(settings).textPreprocessing

    expect(textPreprocessing?.isEnabled).toBe(true)
    expect(textPreprocessing?.isEnabledByStrategy[TextPreprocessingStrategy.STRIP_TAGS]).toBe(false)
    expect(textPreprocessing?.isEnabledByStrategy[TextPreprocessingStrategy.STRIP_URL_PREFIXES]).toBe(false)
    expect(textPreprocessing?.isEnabledByStrategy[TextPreprocessingStrategy.TIDY_WHITESPACE]).toBe(false)
    expect(textPreprocessing?.isEnabledByStrategy[TextPreprocessingStrategy.STRIP_BRACKET_CONTENT]).toBe(false)
    expect(textPreprocessing?.isEnabledByStrategy[TextPreprocessingStrategy.DROP_BRACKET_CHARACTERS]).toBe(false)
    expect(textPreprocessing?.isEnabledByStrategy[TextPreprocessingStrategy.CAP_CHARACTERS]).toBe(true)
    expect(textPreprocessing?.maxChars).toBe(1000)
  })

  it('turns the cap off when a v1 backup carries only maxChars 0', () => {
    const textPreprocessing = patchFrom({ maxChars: 0 }).textPreprocessing

    expect(textPreprocessing?.isEnabledByStrategy[TextPreprocessingStrategy.STRIP_TAGS]).toBe(true)
    expect(textPreprocessing?.isEnabledByStrategy[TextPreprocessingStrategy.CAP_CHARACTERS]).toBe(false)
    expect(textPreprocessing?.maxChars).toBe(0)
  })

  it('leaves text preprocessing alone when the backup holds no usable value', () => {
    expect(patchFrom({})).toEqual({})
    expect(patchFrom({ schemaVersion: 5, theme: 'dark' })).toEqual({ theme: 'dark' })
    expect(patchFrom({ shouldCleanText: 'yes', textPreprocessing: 'nope' })).toEqual({})
  })

  it('refuses a backup created by a newer version', () => {
    expect(() => {
      return new TestConfigBackupService().parseBackupForTest({ raw: backupRawWith({ schemaVersion: 3, voices: [] }) })
    }).toThrow('This backup was created by a newer version of Text Lantern.')
  })
})
