// Supplements: no power-life-cycle.contract.yaml exists for this module on purpose.
// Covers: sleep and screen lock stop a reading only while one is in progress, so an ERROR message stays; waking up
// registers the global shortcuts again and checks for a stale update once, after a delay; destroying the life cycle
// removes every listener and the pending check. This is a Vitest fallback because contract yaml cannot express it: the
// module imports `powerMonitor` from `electron` and reads `constant()`, which reads `app.isPackaged` during module
// evaluation, and the behavior is driven by emitted events and timers.
import { EventEmitter } from 'node:events'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { TtsState } from '#src/shared/types'

const ttsMock = vi.hoisted(() => {
  return { getStatus: vi.fn(), silencePlayback: vi.fn(), stop: vi.fn() }
})

const updateMock = vi.hoisted(() => {
  return { checkIfStale: vi.fn<() => Promise<void>>() }
})

const shortcutsMock = vi.hoisted(() => {
  return { registerAll: vi.fn() }
})

const loggerMock = vi.hoisted(() => {
  return { warn: vi.fn() }
})

const electronMock = vi.hoisted(() => {
  return { powerMonitor: undefined as unknown }
})

vi.mock('electron', () => ({
  app: {
    getAppPath: vi.fn((): string => '/tmp/text-lantern-test'),
    getPath: vi.fn((): string => '/tmp/text-lantern-test'),
    isPackaged: false,
  },
  get powerMonitor(): unknown {
    return electronMock.powerMonitor
  },
}))

vi.mock('#src/main/business/service/tts-service', () => {
  return { ttsServiceSingleton: () => ttsMock }
})

vi.mock('#src/main/business/service/update-service', () => {
  return { updateServiceSingleton: () => updateMock }
})

vi.mock('#src/main/lib/shortcuts', () => {
  return { shortcutsSingleton: () => shortcutsMock }
})

vi.mock('#src/main/util/logger', () => {
  return { logger: () => loggerMock }
})

const powerMonitor = new EventEmitter()
electronMock.powerMonitor = powerMonitor

const { PowerLifeCycle } = await import('#src/main/app-boot/init/power-life-cycle')
const { constant } = await import('#src/main/util/constants')

describe('PowerLifeCycle', () => {
  let lifeCycle: InstanceType<typeof PowerLifeCycle>

  beforeEach(async () => {
    vi.useFakeTimers()
    updateMock.checkIfStale.mockResolvedValue(undefined)
    lifeCycle = new PowerLifeCycle()
    await lifeCycle.create()
  })

  afterEach(async () => {
    await lifeCycle.destroy()
    vi.useRealTimers()
  })

  describe.each(['suspend', 'lock-screen'])('on %s', (event) => {
    it.each([TtsState.LISTENING, TtsState.SYNTHESIZING, TtsState.READING])('stops while %s', (state) => {
      ttsMock.getStatus.mockReturnValue({ state })

      powerMonitor.emit(event)

      expect(ttsMock.stop).toHaveBeenCalledTimes(1)
    })

    it('does nothing while IDLE', () => {
      ttsMock.getStatus.mockReturnValue({ state: TtsState.IDLE })

      powerMonitor.emit(event)

      expect(ttsMock.stop).not.toHaveBeenCalled()
      expect(ttsMock.silencePlayback).not.toHaveBeenCalled()
    })

    it('silences leftover audio but keeps the message while ERROR', () => {
      ttsMock.getStatus.mockReturnValue({ state: TtsState.ERROR })

      powerMonitor.emit(event)

      expect(ttsMock.silencePlayback).toHaveBeenCalledTimes(1)
      expect(ttsMock.stop).not.toHaveBeenCalled()
    })
  })

  it('registers the shortcuts at once and checks for an update only after the delay', async () => {
    powerMonitor.emit('resume')

    expect(shortcutsMock.registerAll).toHaveBeenCalledTimes(1)
    await vi.advanceTimersByTimeAsync(constant().update.resumeCheckDelayMs - 1)
    expect(updateMock.checkIfStale).not.toHaveBeenCalled()
    await vi.advanceTimersByTimeAsync(1)
    expect(updateMock.checkIfStale).toHaveBeenCalledTimes(1)
  })

  it('keeps a single pending check across repeated wake ups', async () => {
    powerMonitor.emit('resume')
    powerMonitor.emit('resume')

    await vi.advanceTimersByTimeAsync(constant().update.resumeCheckDelayMs)

    expect(updateMock.checkIfStale).toHaveBeenCalledTimes(1)
  })

  it('logs a failed update check', async () => {
    const failure = new Error('offline')
    updateMock.checkIfStale.mockRejectedValue(failure)

    powerMonitor.emit('resume')
    await vi.advanceTimersByTimeAsync(constant().update.resumeCheckDelayMs)

    expect(loggerMock.warn).toHaveBeenCalledWith('Update check after resume failed:', failure)
  })

  it('removes its listeners and the pending check when destroyed', async () => {
    powerMonitor.emit('resume')

    await lifeCycle.destroy()
    await vi.advanceTimersByTimeAsync(constant().update.resumeCheckDelayMs)

    expect(updateMock.checkIfStale).not.toHaveBeenCalled()
    expect(powerMonitor.eventNames()).toEqual([])
  })
})
