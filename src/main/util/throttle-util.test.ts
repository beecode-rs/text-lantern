// Supplements: no throttle-util.contract.yaml exists for this module on purpose.
// Covers: ThrottleUtil emits the first value at once, then at most once per interval, keeps the newest held back value
// for `flush`, and never emits a value twice or on its own later. This is a Vitest fallback because contract yaml cannot
// express it: the behaviour is a sequence of calls on one instance with the clock moved between them.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { ThrottleUtil } from '#src/main/util/throttle-util'

describe('ThrottleUtil', () => {
  const onEmit = vi.fn<(value: number) => void>()

  const createThrottle = (): ThrottleUtil<number> => {
    return new ThrottleUtil<number>({ intervalMs: 150, onEmit })
  }

  beforeEach(() => {
    vi.useFakeTimers()
  })

  afterEach(() => {
    vi.useRealTimers()
  })

  it('emits the first value at once', () => {
    createThrottle().push(1)

    expect(onEmit.mock.calls).toEqual([[1]])
  })

  it('emits at most once per interval', () => {
    const throttle = createThrottle()

    throttle.push(1)
    vi.advanceTimersByTime(149)
    throttle.push(2)

    expect(onEmit.mock.calls).toEqual([[1]])

    vi.advanceTimersByTime(1)
    throttle.push(3)

    expect(onEmit.mock.calls).toEqual([[1], [3]])
  })

  it('emits the newest held back value on flush, only once', () => {
    const throttle = createThrottle()

    throttle.push(1)
    throttle.push(2)
    throttle.push(3)
    throttle.flush()
    throttle.flush()

    expect(onEmit.mock.calls).toEqual([[1], [3]])
  })

  it('does not repeat a value that was already emitted', () => {
    const throttle = createThrottle()

    throttle.push(1)
    throttle.flush()

    expect(onEmit.mock.calls).toEqual([[1]])
  })

  it('emits nothing on flush before any value', () => {
    createThrottle().flush()

    expect(onEmit).not.toHaveBeenCalled()
  })

  it('never emits on its own after the interval', () => {
    const throttle = createThrottle()

    throttle.push(1)
    throttle.push(2)
    vi.advanceTimersByTime(1000)

    expect(onEmit.mock.calls).toEqual([[1]])
  })
})
