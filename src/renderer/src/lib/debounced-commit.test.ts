// Supplements: no debounced-commit.contract.yaml exists for this module on purpose.
// Covers: when DebouncedCommit hands a slider value to its owner: once the value has been still for the delay, at
// once on a flush, never twice for the value the owner already has or is about to get, and again after the owner
// changed it. This is a Vitest fallback because contract yaml cannot express it: the behaviour depends on fake
// timers and on the number and order of calls to the commit callback.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { DebouncedCommit } from '#src/renderer/src/lib/debounced-commit'

const buildSubject = () => {
  const commit = vi.fn<(value: number) => void>()
  const subject = new DebouncedCommit<number>({ commit, delayMs: 250, ownerValue: 1 })

  return { commit, subject }
}

describe('DebouncedCommit', () => {
  beforeEach(() => {
    vi.useFakeTimers()
  })

  afterEach(() => {
    vi.useRealTimers()
  })

  it('commits only the last value, once it has been still for the delay', () => {
    const { commit, subject } = buildSubject()

    subject.schedule(1.1)
    vi.advanceTimersByTime(200)
    subject.schedule(1.2)
    vi.advanceTimersByTime(249)

    expect(commit).not.toHaveBeenCalled()
    expect(subject.hasPending()).toBe(true)

    vi.advanceTimersByTime(1)

    expect(commit.mock.calls).toEqual([[1.2]])
    expect(subject.hasPending()).toBe(false)
  })

  it('commits at once on a flush and not a second time when the delay ends', () => {
    const { commit, subject } = buildSubject()

    subject.schedule(1.5)
    subject.flush()
    subject.flush()
    vi.advanceTimersByTime(1000)

    expect(commit.mock.calls).toEqual([[1.5]])
  })

  it('does nothing on a flush with no edit', () => {
    const { commit, subject } = buildSubject()

    subject.flush()

    expect(commit).not.toHaveBeenCalled()
  })

  it('skips a value the owner already has or was already sent', () => {
    const { commit, subject } = buildSubject()

    subject.schedule(1)
    subject.flush()
    subject.schedule(2)
    subject.flush()
    subject.schedule(2)
    subject.flush()

    expect(commit.mock.calls).toEqual([[2]])
  })

  it('commits a return to the old value while the owner still holds it', () => {
    const { commit, subject } = buildSubject()

    subject.schedule(2)
    subject.flush()
    subject.schedule(1)
    subject.flush()

    expect(commit.mock.calls).toEqual([[2], [1]])
  })

  it('commits an earlier value again after the owner changed it', () => {
    const { commit, subject } = buildSubject()

    subject.schedule(2)
    subject.flush()
    subject.syncOwnerValue(3)
    subject.schedule(2)
    subject.flush()

    expect(commit.mock.calls).toEqual([[2], [2]])
  })
})
