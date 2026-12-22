// Supplements: no settings-dal.contract.yaml exists for this module on purpose.
// Covers: how SettingsDal reads `voiceIdleUnloadMinutes`, how long a Piper or Kokoro voice stays loaded without
// reading. A missing value means the default of 10 minutes, a selectable value is kept (0 means never unload), and
// a number that is not offered or a value that is not a number is replaced by the default, so the idle timer and the
// settings list only ever see an offered choice. This is a Vitest fallback because contract yaml cannot express
// it: settings-dal transitively imports `electron` (`#src/main/util/constants` reads `app.isPackaged` during module
// evaluation), and contract mocks intercept unit calls, not module-load property reads on an npm package. The
// protected `_buildSettings` is exposed through a test subclass.
import { describe, expect, it, vi } from 'vitest'

import type { Settings } from '#src/shared/types'

vi.mock('electron', () => ({
  app: {
    getAppPath: vi.fn((): string => '/tmp/text-lantern-test'),
    getPath: vi.fn((): string => '/tmp/text-lantern-test'),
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

describe('SettingsDal._buildSettings voice idle unload', () => {
  const defaults = constant().settings.defaultSettings
  const minutesFrom = (parsed: Record<string, unknown>): number => {
    return new TestSettingsDal().buildSettingsForTest({ defaults, parsed }).voiceIdleUnloadMinutes
  }

  it('uses 10 minutes when the setting was never stored', () => {
    expect(minutesFrom({})).toBe(10)
  })

  it('keeps every selectable value, including 0 for never unload', () => {
    expect(minutesFrom({ voiceIdleUnloadMinutes: 5 })).toBe(5)
    expect(minutesFrom({ voiceIdleUnloadMinutes: 30 })).toBe(30)
    expect(minutesFrom({ voiceIdleUnloadMinutes: 0 })).toBe(0)
  })

  it('replaces a number that is not offered with the default', () => {
    expect(minutesFrom({ voiceIdleUnloadMinutes: 7 })).toBe(10)
    expect(minutesFrom({ voiceIdleUnloadMinutes: -5 })).toBe(10)
  })

  it('replaces a value that is not a number with the default', () => {
    expect(minutesFrom({ voiceIdleUnloadMinutes: '30' })).toBe(10)
    expect(minutesFrom({ voiceIdleUnloadMinutes: null })).toBe(10)
  })
})
