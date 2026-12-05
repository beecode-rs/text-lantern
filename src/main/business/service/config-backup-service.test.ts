// Supplements: no config-backup-service.contract.yaml exists for this module on purpose.
// Covers: how config backups treat macOS system voices: the voice id validation accepts their names (spaces,
// parentheses, accented letters) but still rejects path segments, the export leaves them out of the downloadable
// voice inventory, an import never tries to download one, and the "supported macOS voice languages" setting is
// restored only as a list of strings. This is a Vitest fallback because contract yaml cannot express it: the
// service transitively imports `electron` (`#src/main/util/constants` reads `app.isPackaged` during module
// evaluation), and contract mocks intercept unit calls, not module-load property reads on an npm package.
// Protected members are exposed through a test subclass; the voice catalogue and the download engines are
// replaced, so nothing is read from disk or downloaded.
import { describe, expect, it, vi } from 'vitest'

import { type Settings, type Voice, TtsProvider } from '#src/shared/types'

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

const backupRawWith = (voices: unknown): string => {
  return JSON.stringify({
    app: constant().configBackup.appIdentifier,
    exportedAt: 0,
    schemaVersion: constant().configBackup.currentSchemaVersion,
    settings: {},
    voices,
  })
}

describe('ConfigBackupService voice id validation', () => {
  it('accepts macOS voice names with spaces, parentheses and accented letters', () => {
    const voices = ['PIPER/en_US-lessac-medium', 'MACOS/Samantha', 'MACOS/Eddy (English (US))', 'MACOS/Amélie']

    expect(new TestConfigBackupService().parseBackupForTest({ raw: backupRawWith(voices) }).voices).toEqual(voices)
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
