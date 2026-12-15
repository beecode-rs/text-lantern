// Supplements: no settings-dal.contract.yaml exists for this module on purpose.
// Covers: how SettingsDal migrates the legacy cleaning switches and the character cap into `textPreprocessing`,
// normalizes a stored v5 object, merges a partial nested patch over the stored value, and persists the result
// without the three legacy keys the file used to carry.
// This is a Vitest fallback because contract yaml cannot express it: settings-dal transitively imports `electron`
// (`#src/main/util/constants` reads `app.isPackaged` during module evaluation). The protected `_buildSettings` is
// exposed through a test subclass; the on-disk cases use a temporary folder.
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { describe, expect, it, vi } from 'vitest'

import { BracketType, type Settings, TextPreprocessingStrategy } from '#src/shared/types'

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

const buildFrom = (parsed: Record<string, unknown>): Settings => {
  return new TestSettingsDal().buildSettingsForTest({ defaults: constant().settings.defaultSettings, parsed })
}

const withTempUserData = (run: (userDataDir: string) => void): void => {
  const userDataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'text-lantern-settings-'))
  appMock.getPath.mockReturnValue(userDataDir)
  try {
    run(userDataDir)
  } finally {
    appMock.getPath.mockReturnValue('/tmp/text-lantern-test')
    fs.rmSync(userDataDir, { force: true, recursive: true })
  }
}

describe('SettingsDal._buildSettings text preprocessing migration', () => {
  it('maps clean on, strip on, maxChars 0 to content stripping and no cap', () => {
    const { textPreprocessing } = buildFrom({ maxChars: 0, shouldCleanText: true, shouldStripBrackets: true })

    expect(textPreprocessing.isEnabledByStrategy[TextPreprocessingStrategy.STRIP_BRACKET_CONTENT]).toBe(true)
    expect(textPreprocessing.isEnabledByStrategy[TextPreprocessingStrategy.DROP_BRACKET_CHARACTERS]).toBe(false)
    expect(textPreprocessing.isEnabledByStrategy[TextPreprocessingStrategy.CAP_CHARACTERS]).toBe(false)
    expect(textPreprocessing.maxChars).toBe(0)
  })

  it('maps clean on, strip off to bracket character dropping', () => {
    const { textPreprocessing } = buildFrom({ shouldCleanText: true, shouldStripBrackets: false })

    expect(textPreprocessing.isEnabledByStrategy[TextPreprocessingStrategy.DROP_BRACKET_CHARACTERS]).toBe(true)
    expect(textPreprocessing.isEnabledByStrategy[TextPreprocessingStrategy.STRIP_BRACKET_CONTENT]).toBe(false)
  })

  it('maps clean off to every cleaning step off and keeps the cap', () => {
    const { textPreprocessing } = buildFrom({ maxChars: 1000, shouldCleanText: false, shouldStripBrackets: true })
    const { isEnabledByStrategy } = textPreprocessing

    expect(isEnabledByStrategy[TextPreprocessingStrategy.STRIP_TAGS]).toBe(false)
    expect(isEnabledByStrategy[TextPreprocessingStrategy.STRIP_URL_PREFIXES]).toBe(false)
    expect(isEnabledByStrategy[TextPreprocessingStrategy.TIDY_WHITESPACE]).toBe(false)
    expect(isEnabledByStrategy[TextPreprocessingStrategy.STRIP_BRACKET_CONTENT]).toBe(false)
    expect(isEnabledByStrategy[TextPreprocessingStrategy.DROP_BRACKET_CHARACTERS]).toBe(false)
    expect(isEnabledByStrategy[TextPreprocessingStrategy.CAP_CHARACTERS]).toBe(true)
    expect(textPreprocessing.isEnabled).toBe(true)
    expect(textPreprocessing.maxChars).toBe(1000)
  })

  it('reads the v1 names and leaves the new steps off', () => {
    const { textPreprocessing } = buildFrom({ cleanText: false, stripBrackets: false })

    expect(textPreprocessing.isEnabledByStrategy[TextPreprocessingStrategy.STRIP_TAGS]).toBe(false)
    expect(textPreprocessing.isEnabledByStrategy[TextPreprocessingStrategy.SPEAK_TAGS]).toBe(false)
    expect(textPreprocessing.longPathSegmentKeepCount).toBe(2)
  })

  it('fills missing keys of a v5 object with defaults', () => {
    const { textPreprocessing } = buildFrom({
      textPreprocessing: { isEnabledByStrategy: { SPEAK_TAGS: true }, maxChars: 10 },
    })

    expect(textPreprocessing.isEnabledByStrategy[TextPreprocessingStrategy.SPEAK_TAGS]).toBe(true)
    expect(textPreprocessing.isEnabledByStrategy[TextPreprocessingStrategy.STRIP_TAGS]).toBe(true)
    expect(textPreprocessing.maxChars).toBe(10)
    expect(textPreprocessing.longPathSegmentKeepCount).toBe(2)
  })

  it('replaces wrong types with defaults', () => {
    const { textPreprocessing } = buildFrom({
      textPreprocessing: { isEnabled: 'yes', isEnabledByStrategy: { STRIP_TAGS: 'no' }, maxChars: 'many' },
    })

    expect(textPreprocessing.isEnabled).toBe(true)
    expect(textPreprocessing.isEnabledByStrategy[TextPreprocessingStrategy.STRIP_TAGS]).toBe(true)
    expect(textPreprocessing.maxChars).toBe(6000)
    expect(textPreprocessing.droppedBracketTypes).toEqual([BracketType.ROUND, BracketType.SQUARE, BracketType.CURLY])
  })

  it('keeps the bracket types a v5 object stores and drops the unknown ones', () => {
    const { textPreprocessing } = buildFrom({
      textPreprocessing: { droppedBracketTypes: ['ANGLE', 'NOPE', 'ROUND'], strippedBracketTypes: [] },
    })

    expect(textPreprocessing.droppedBracketTypes).toEqual([BracketType.ROUND, BracketType.ANGLE])
    expect(textPreprocessing.strippedBracketTypes).toEqual([])
  })
})

describe('SettingsDal text preprocessing on disk', () => {
  it('merges a partial nested patch over the stored value', () => {
    withTempUserData(() => {
      const dal = new SettingsDal()
      dal.init()
      dal.update({
        patch: {
          textPreprocessing: {
            droppedBracketTypes: ['ANGLE'],
            isEnabledByStrategy: { STRIP_URL_PREFIXES: false },
            maxChars: 99,
          } as never,
        },
      })
      const before = dal.get().textPreprocessing

      dal.update({ patch: { textPreprocessing: { isEnabledByStrategy: { SPEAK_TAGS: true } } as never } })
      const after = dal.get().textPreprocessing

      expect(after.isEnabledByStrategy[TextPreprocessingStrategy.SPEAK_TAGS]).toBe(true)
      expect(after.isEnabledByStrategy[TextPreprocessingStrategy.STRIP_URL_PREFIXES]).toBe(false)
      expect(after.maxChars).toBe(99)
      expect(after.droppedBracketTypes).toEqual([BracketType.ANGLE])
      expect(after.strippedBracketTypes).toEqual(before.strippedBracketTypes)
      expect(after.isEnabled).toBe(before.isEnabled)
      expect(after.longPathSegmentKeepCount).toBe(before.longPathSegmentKeepCount)
      expect({
        ...after,
        isEnabledByStrategy: { ...after.isEnabledByStrategy, SPEAK_TAGS: false },
      }).toEqual(before)
    })
  })

  it('upgrades a legacy settings.json and survives a save and reload', () => {
    withTempUserData((userDataDir) => {
      fs.writeFileSync(
        path.join(userDataDir, 'settings.json'),
        JSON.stringify({ maxChars: 0, schemaVersion: 4, shouldCleanText: true, shouldStripBrackets: true }),
        'utf8',
      )
      const dal = new SettingsDal()
      dal.init()
      dal.update({ patch: { rate: 1.5 } })
      const stored = JSON.parse(fs.readFileSync(path.join(userDataDir, 'settings.json'), 'utf8')) as Settings
      const reloaded = new SettingsDal().init()

      expect(stored.schemaVersion).toBe(5)
      expect(stored.textPreprocessing.isEnabledByStrategy[TextPreprocessingStrategy.STRIP_BRACKET_CONTENT]).toBe(true)
      expect(stored.textPreprocessing.maxChars).toBe(0)
      expect(stored).not.toHaveProperty('maxChars')
      expect(stored).not.toHaveProperty('shouldCleanText')
      expect(stored).not.toHaveProperty('shouldStripBrackets')
      expect(reloaded.textPreprocessing).toEqual(stored.textPreprocessing)
    })
  })
})
