// Supplements: no settings-dal.contract.yaml exists for this module on purpose.
// Covers: how SettingsDal reads and stores `macOsVoiceLanguages`, the languages whose macOS voices the app offers.
// An unset value means every language, an empty list means none, and a value that is not a list of strings is
// replaced by the default instead of reaching the renderer, where the voice lists and the language picker rely on
// it being either absent or an array. The on-disk case proves that "every language" survives a save and a reload
// as an absent key rather than turning into "none". This is a Vitest fallback because contract yaml cannot express
// it: settings-dal transitively imports `electron` (`#src/main/util/constants` reads `app.isPackaged` during module
// evaluation), and contract mocks intercept unit calls, not module-load property reads on an npm package. The
// protected `_buildSettings` is exposed through a test subclass; the on-disk case uses a temporary folder.
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { describe, expect, it, vi } from 'vitest'

import type { Settings } from '#src/shared/types'

const appMock = vi.hoisted(() => {
  return { getPath: vi.fn((): string => '/tmp/text-lantern-test') }
})

vi.mock('electron', () => ({
  app: {
    getAppPath: vi.fn((): string => '/tmp/text-lantern-test'),
    getPath: appMock.getPath,
    isPackaged: false,
  },
}))

const { SettingsDal } = await import('#src/main/dal/settings-dal')
const { constant } = await import('#src/main/util/constants')

class TestSettingsDal extends SettingsDal {
  buildSettingsForTest(params: { defaults: Settings; parsed: Record<string, unknown> }): Settings {
    return this._buildSettings({ defaults: params.defaults, parsed: params.parsed as Partial<Settings> })
  }
}

const readSettingsFile = (userDataDir: string): Record<string, unknown> => {
  return JSON.parse(fs.readFileSync(path.join(userDataDir, 'settings.json'), 'utf8')) as Record<string, unknown>
}

describe('SettingsDal._buildSettings macOS voice languages', () => {
  const defaults = constant().settings.defaultSettings

  it('leaves the setting unset, meaning every language, when it was never stored', () => {
    expect(new TestSettingsDal().buildSettingsForTest({ defaults, parsed: {} }).macOsVoiceLanguages).toBeUndefined()
  })

  it('keeps a stored list, including an empty one that means no language', () => {
    const listed = new TestSettingsDal().buildSettingsForTest({
      defaults,
      parsed: { macOsVoiceLanguages: ['en', 'fr'] },
    })

    expect(listed.macOsVoiceLanguages).toEqual(['en', 'fr'])

    expect(
      new TestSettingsDal().buildSettingsForTest({ defaults, parsed: { macOsVoiceLanguages: [] } }).macOsVoiceLanguages,
    ).toEqual([])
  })

  it('replaces a value that is not a list with the default', () => {
    expect(
      new TestSettingsDal().buildSettingsForTest({ defaults, parsed: { macOsVoiceLanguages: 'en' } })
        .macOsVoiceLanguages,
    ).toBeUndefined()

    expect(
      new TestSettingsDal().buildSettingsForTest({ defaults, parsed: { macOsVoiceLanguages: null } })
        .macOsVoiceLanguages,
    ).toBeUndefined()
  })

  it('drops entries that are not strings', () => {
    const built = new TestSettingsDal().buildSettingsForTest({
      defaults,
      parsed: { macOsVoiceLanguages: ['en', 7, null, 'fr'] },
    })

    expect(built.macOsVoiceLanguages).toEqual(['en', 'fr'])
  })
})

describe('SettingsDal macOS voice languages on disk', () => {
  it('stores a list and an empty list, and drops the key again for every language', () => {
    const userDataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'text-lantern-settings-'))
    appMock.getPath.mockReturnValue(userDataDir)
    try {
      const dal = new SettingsDal()
      dal.init()

      expect(dal.get().macOsVoiceLanguages).toBeUndefined()

      dal.update({ patch: { macOsVoiceLanguages: ['en'] } })

      expect(readSettingsFile(userDataDir).macOsVoiceLanguages).toEqual(['en'])

      dal.update({ patch: { macOsVoiceLanguages: [] } })

      expect(readSettingsFile(userDataDir).macOsVoiceLanguages).toEqual([])

      dal.update({ patch: { macOsVoiceLanguages: undefined } })

      expect('macOsVoiceLanguages' in readSettingsFile(userDataDir)).toBe(false)

      expect(new SettingsDal().init().macOsVoiceLanguages).toBeUndefined()
    } finally {
      appMock.getPath.mockReturnValue('/tmp/text-lantern-test')
      fs.rmSync(userDataDir, { force: true, recursive: true })
    }
  })
})
