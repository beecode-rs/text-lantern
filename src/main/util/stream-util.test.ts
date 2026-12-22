// Supplements: no stream-util.contract.yaml exists for this module on purpose.
// Covers: streamUtil.writeWithBackpressure returns at once while the stream accepts data, otherwise waits for `drain`,
// rejects when the stream errors or closes first (also when it already had), and leaves no listener behind. This is a
// Vitest fallback because contract yaml cannot express it: the subject is a live stream whose events are released
// between the call and its settlement.
import { Writable } from 'node:stream'
import { describe, expect, it } from 'vitest'

import { streamUtil } from '#src/main/util/stream-util'

type SlowStream = { releases: Array<(error?: Error) => void>; stream: Writable }

const createSlowStream = (params: { highWaterMark: number }): SlowStream => {
  const releases: Array<(error?: Error) => void> = []
  const stream = new Writable({
    highWaterMark: params.highWaterMark,
    write: (_chunk, _encoding, callback) => {
      releases.push(callback)
    },
  })
  stream.on('error', () => {
    return undefined
  })

  return { releases, stream }
}

const listenerCounts = (stream: Writable): number[] => {
  return ['drain', 'close', 'error'].map((eventName) => {
    return stream.listenerCount(eventName)
  })
}

describe('streamUtil.writeWithBackpressure', () => {
  it('resolves without waiting while the buffer has room', async () => {
    const { stream } = createSlowStream({ highWaterMark: 1024 })

    await expect(streamUtil.writeWithBackpressure({ chunk: Buffer.alloc(8), stream })).resolves.toBeUndefined()
  })

  it('waits for drain when the buffer is full', async () => {
    const { releases, stream } = createSlowStream({ highWaterMark: 4 })
    const listenersBefore = listenerCounts(stream)
    let isSettled = false
    const writing = streamUtil.writeWithBackpressure({ chunk: Buffer.alloc(8), stream }).then(() => {
      isSettled = true
    })
    await new Promise((resolve) => {
      setImmediate(resolve)
    })

    expect(isSettled).toBe(false)

    releases[0]?.()
    await writing

    expect(isSettled).toBe(true)
    expect(listenerCounts(stream)).toEqual(listenersBefore)
  })

  it('rejects when the stream errors while waiting for drain', async () => {
    const { releases, stream } = createSlowStream({ highWaterMark: 4 })
    const writing = streamUtil.writeWithBackpressure({ chunk: Buffer.alloc(8), stream })

    releases[0]?.(new Error('disk full'))

    await expect(writing).rejects.toThrow('disk full')
  })

  it('rejects when the stream is destroyed without an error while waiting for drain', async () => {
    const { stream } = createSlowStream({ highWaterMark: 4 })
    const writing = streamUtil.writeWithBackpressure({ chunk: Buffer.alloc(8), stream })

    stream.destroy()

    await expect(writing).rejects.toThrow('The stream closed before it could drain.')
  })

  it('rejects at once when the stream had already errored', async () => {
    const { stream } = createSlowStream({ highWaterMark: 4 })
    stream.destroy(new Error('no space'))

    await expect(streamUtil.writeWithBackpressure({ chunk: Buffer.alloc(8), stream })).rejects.toThrow('no space')
  })

  it('rejects at once when the stream had already been destroyed and closed', async () => {
    const { stream } = createSlowStream({ highWaterMark: 4 })
    stream.destroy()
    await new Promise((resolve) => {
      setImmediate(resolve)
    })

    await expect(streamUtil.writeWithBackpressure({ chunk: Buffer.alloc(8), stream })).rejects.toThrow(
      'The stream was destroyed before it could drain.',
    )
  })
})
