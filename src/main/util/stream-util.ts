import { once } from 'node:events'
import { type Writable } from 'node:stream'

export const streamUtil = {
  async writeWithBackpressure(params: { chunk: Buffer; stream: Writable }): Promise<void> {
    const { chunk, stream } = params
    if (stream.write(chunk)) {
      return
    }
    if (stream.errored) {
      throw stream.errored
    }
    if (stream.destroyed) {
      throw new Error('The stream was destroyed before it could drain.')
    }
    const listenerController = new AbortController()
    const { signal } = listenerController
    try {
      await Promise.race([
        once(stream, 'drain', { signal }),
        once(stream, 'close', { signal }).then(() => {
          throw new Error('The stream closed before it could drain.')
        }),
      ])
    } finally {
      listenerController.abort()
    }
  },
}
