// Supplements: no latest-probe.contract.yaml exists for this module on purpose.
// Covers: when LatestProbe starts a probe and which reply it applies: an automatic run is skipped while a probe is
// in flight or shortly after one started, a requested run always starts, and an older reply never overwrites a
// newer one. This is a Vitest fallback because contract yaml cannot express it: the behaviour depends on fake
// timers and on the order in which pending promises settle.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { LatestProbe } from '#src/renderer/src/lib/latest-probe'

const buildSubject = () => {
  const resolvers: ((reply: string) => void)[] = []
  const rejecters: ((err: Error) => void)[] = []
  const apply = vi.fn<(reply: string) => void>()
  const probe = vi.fn((): Promise<string> => {
    return new Promise<string>((resolve, reject) => {
      resolvers.push(resolve)
      rejecters.push(reject)
    })
  })
  const subject = new LatestProbe<string>({ apply, minGapMs: 1500, probe })

  return { apply, probe, rejecters, resolvers, subject }
}

describe('LatestProbe', () => {
  beforeEach(() => {
    vi.useFakeTimers()
  })

  afterEach(() => {
    vi.useRealTimers()
  })

  it('skips an automatic run while a probe is in flight, however long ago it started', async () => {
    const { probe, resolvers, subject } = buildSubject()

    const first = subject.runIfDue()
    vi.advanceTimersByTime(5000)
    await subject.runIfDue()

    expect(probe).toHaveBeenCalledTimes(1)

    resolvers[0]('first')
    await first
  })

  it('skips an automatic run until the gap since the last start has passed', async () => {
    const { probe, resolvers, subject } = buildSubject()

    const first = subject.runIfDue()
    resolvers[0]('first')
    await first
    vi.advanceTimersByTime(1499)
    await subject.runIfDue()

    expect(probe).toHaveBeenCalledTimes(1)

    vi.advanceTimersByTime(1)
    const second = subject.runIfDue()
    resolvers[1]('second')
    await second

    expect(probe).toHaveBeenCalledTimes(2)
  })

  it('always starts a requested run and drops the older reply that arrives late', async () => {
    const { apply, resolvers, subject } = buildSubject()

    const older = subject.runIfDue()
    const newer = subject.runNow()
    resolvers[1]('newer')
    await newer
    resolvers[0]('older')
    await older

    expect(apply.mock.calls).toEqual([['newer']])
  })

  it('runs again after a probe failed', async () => {
    const { apply, probe, rejecters, resolvers, subject } = buildSubject()

    const failed = subject.runIfDue()
    rejecters[0](new Error('no reply'))

    await expect(failed).rejects.toThrow('no reply')

    vi.advanceTimersByTime(1500)
    const second = subject.runIfDue()
    resolvers[1]('second')
    await second

    expect(probe).toHaveBeenCalledTimes(2)
    expect(apply.mock.calls).toEqual([['second']])
  })
})
