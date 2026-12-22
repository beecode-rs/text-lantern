// Supplements: no stream-player.contract.yaml exists for this module on purpose.
// Covers: when the player suspends its AudioContext. This is a Vitest fallback because contract yaml cannot express
// it: the subject needs a stubbed AudioContext global, fake timers and assertions on calls made over time.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { FakeAudioContext } from '#src/renderer/src/lib/_fake-audio-context'
import { StreamPlayer } from '#src/renderer/src/lib/stream-player'

const chunk = new Uint8Array(3200)

const context = (): FakeAudioContext => {
  return FakeAudioContext.INSTANCES[0] as FakeAudioContext
}

const finishSources = (): void => {
  context().sources.forEach((source) => {
    source.onended?.()
  })
}

describe('StreamPlayer idle suspend', () => {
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
    const player = new StreamPlayer()
    player.start({ sampleRate: 16000 })
    player.stop()
    vi.advanceTimersByTime(2999)

    expect(context().suspend).not.toHaveBeenCalled()

    vi.advanceTimersByTime(1)

    expect(context().suspend).toHaveBeenCalledTimes(1)
  })

  it('suspends after playback finishes naturally, and still reports done', () => {
    const player = new StreamPlayer()
    const onDone = vi.fn()
    player.onDone = onDone
    player.start({ sampleRate: 16000 })
    player.feed(chunk)
    player.end()
    finishSources()
    vi.advanceTimersByTime(3000)

    expect(onDone).toHaveBeenCalledTimes(1)
    expect(context().suspend).toHaveBeenCalledTimes(1)
  })

  it('cancels the pending suspend on a new start, and resumes', () => {
    const player = new StreamPlayer()
    player.start({ sampleRate: 16000 })
    player.stop()
    vi.advanceTimersByTime(1000)
    player.start({ sampleRate: 16000 })
    vi.advanceTimersByTime(10000)

    expect(context().suspend).not.toHaveBeenCalled()
    expect(context().resume).toHaveBeenCalledTimes(2)
  })

  it('stays running during a synthesis gap, even when released', () => {
    const player = new StreamPlayer()
    player.start({ sampleRate: 16000 })
    player.feed(chunk)
    finishSources()
    player.releaseWhenIdle()
    vi.advanceTimersByTime(10000)

    expect(context().suspend).not.toHaveBeenCalled()
  })

  it('stays running while ended input is still playing', () => {
    const player = new StreamPlayer()
    player.start({ sampleRate: 16000 })
    player.feed(chunk)
    player.end()
    player.releaseWhenIdle()
    vi.advanceTimersByTime(10000)

    expect(context().suspend).not.toHaveBeenCalled()
  })

  it('suspends when released after prepare without any audio', () => {
    const player = new StreamPlayer()
    player.prepare()
    player.releaseWhenIdle()
    vi.advanceTimersByTime(3000)

    expect(context().suspend).toHaveBeenCalledTimes(1)
  })

  it('suspends an abandoned stream once its scheduled audio has played, without reporting done', () => {
    const player = new StreamPlayer()
    const onDone = vi.fn()
    player.onDone = onDone
    player.start({ sampleRate: 16000 })
    player.feed(chunk)
    player.abandonInput()
    vi.advanceTimersByTime(10000)

    expect(context().suspend).not.toHaveBeenCalled()

    finishSources()
    vi.advanceTimersByTime(3000)

    expect(context().suspend).toHaveBeenCalledTimes(1)
    expect(onDone).not.toHaveBeenCalled()
  })

  it('creates no context when stopped or released before any use', () => {
    const player = new StreamPlayer()
    player.stop()
    player.releaseWhenIdle()

    expect(FakeAudioContext.INSTANCES).toHaveLength(0)
  })
})
