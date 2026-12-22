// Supplements: no waiting-beeper.contract.yaml exists for this module on purpose.
// Covers: when the beeper suspends its AudioContext. This is a Vitest fallback because contract yaml cannot express
// it: the subject needs a stubbed AudioContext global, fake timers and assertions on calls made over time.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { FakeAudioContext } from '#src/renderer/src/lib/_fake-audio-context'
import { WaitingBeeper } from '#src/renderer/src/lib/waiting-beeper'

const context = (): FakeAudioContext => {
  return FakeAudioContext.INSTANCES[0] as FakeAudioContext
}

describe('WaitingBeeper idle suspend', () => {
  beforeEach(() => {
    FakeAudioContext.INSTANCES = []
    vi.stubGlobal('AudioContext', FakeAudioContext)
    vi.useFakeTimers()
  })

  afterEach(() => {
    vi.useRealTimers()
    vi.unstubAllGlobals()
  })

  it('suspends 3 s after stop', () => {
    const beeper = new WaitingBeeper()
    beeper.start({ delayMs: 0 })
    vi.advanceTimersByTime(5000)

    expect(context().suspend).not.toHaveBeenCalled()

    beeper.stop()
    vi.advanceTimersByTime(3000)

    expect(context().suspend).toHaveBeenCalledTimes(1)
  })

  it('suspends 3 s after a preview', () => {
    const beeper = new WaitingBeeper()
    beeper.preview()
    vi.advanceTimersByTime(2999)

    expect(context().suspend).not.toHaveBeenCalled()

    vi.advanceTimersByTime(1)

    expect(context().suspend).toHaveBeenCalledTimes(1)
  })

  it('cancels the pending suspend on a new start', () => {
    const beeper = new WaitingBeeper()
    beeper.preview()
    beeper.start({ delayMs: 5000 })
    vi.advanceTimersByTime(4000)

    expect(context().suspend).not.toHaveBeenCalled()
  })

  it('creates no context when stopped before the first bleep', () => {
    const beeper = new WaitingBeeper()
    beeper.start({ delayMs: 1000 })
    beeper.stop()
    vi.advanceTimersByTime(10000)

    expect(FakeAudioContext.INSTANCES).toHaveLength(0)
  })
})
