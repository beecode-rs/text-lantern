// Supplements: no contract.yaml exists for the download loop of the Kokoro and Piper engines on purpose.
// Covers: a voice file is written byte for byte while its progress only grows and ends at exactly 1, and a connection
// that drops midway rejects with the original error, removes the partial file and leaves no unhandled rejection behind.
// This is a Vitest fallback because contract yaml cannot express it: the engines transitively import `electron`
// (`#src/main/util/constants` reads `app.isPackaged` during module evaluation) and the loop needs live streams.
// The network is a stubbed `fetch`; the files go to a temporary folder that is removed after each case.
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

vi.mock('electron', () => ({
  app: {
    getAppPath: vi.fn((): string => '/tmp/text-lantern-test'),
    getPath: vi.fn((): string => '/tmp/text-lantern-test'),
    isPackaged: false,
  },
}))

const { KokoroEngine } = await import('#src/main/lib/kokoro/engine')
const { PiperEngine } = await import('#src/main/lib/piper/engine')

type DownloadParams = { dest: string; onProgress: (progress: number) => void; url: string }

class TestKokoroEngine extends KokoroEngine {
  downloadForTest(params: DownloadParams): Promise<void> {
    return this._downloadFileWithProgress(params)
  }
}

class TestPiperEngine extends PiperEngine {
  downloadForTest(params: DownloadParams): Promise<void> {
    return this._downloadFileWithProgress(params)
  }
}

const CHUNK_BYTES = 64 * 1024

const CHUNK_COUNT = 20

const chunkAt = (index: number): Uint8Array => {
  return new Uint8Array(CHUNK_BYTES).fill(index)
}

const stubFetch = (params: { failAtChunk?: number }): void => {
  const state = { index: 0 }
  const body = new ReadableStream<Uint8Array>({
    pull(controller) {
      if (state.index === params.failAtChunk) {
        controller.error(new Error('connection lost'))

        return
      }
      if (state.index === CHUNK_COUNT) {
        controller.close()

        return
      }
      controller.enqueue(chunkAt(state.index))
      state.index += 1
    },
  })
  const response = new Response(body, { headers: { 'content-length': String(CHUNK_BYTES * CHUNK_COUNT) } })
  vi.stubGlobal('fetch', () => Promise.resolve(response))
}

describe.each([
  { createEngine: () => new TestKokoroEngine(), name: 'KokoroEngine' },
  { createEngine: () => new TestPiperEngine(), name: 'PiperEngine' },
])('$name download loop', ({ createEngine }) => {
  let folder: string

  let dest: string

  const unhandled: unknown[] = []

  const onUnhandled = (reason: unknown): void => {
    unhandled.push(reason)
  }

  beforeEach(() => {
    folder = fs.mkdtempSync(path.join(os.tmpdir(), 'text-lantern-download-'))
    dest = path.join(folder, 'voice.onnx')
    unhandled.length = 0
    process.on('unhandledRejection', onUnhandled)
  })

  afterEach(() => {
    process.off('unhandledRejection', onUnhandled)
    vi.unstubAllGlobals()
    fs.rmSync(folder, { force: true, recursive: true })
  })

  it('writes every byte and reports growing progress that ends at 1', async () => {
    stubFetch({})
    const progress: number[] = []

    await createEngine().downloadForTest({
      dest,
      onProgress: (value) => {
        progress.push(value)
      },
      url: 'https://example.test/voice.onnx',
    })

    const expected = Buffer.concat(Array.from({ length: CHUNK_COUNT }, (_unused, index) => chunkAt(index)))
    expect(fs.readFileSync(dest).equals(expected)).toBe(true)
    expect(progress).toEqual([...progress].sort((a, b) => a - b))
    expect(progress.at(-1)).toBe(1)
    expect(progress.length).toBeLessThan(CHUNK_COUNT)
  })

  it('rejects, removes the partial file and leaves no unhandled rejection when the connection drops', async () => {
    stubFetch({ failAtChunk: 5 })

    await expect(
      createEngine().downloadForTest({ dest, onProgress: () => undefined, url: 'https://example.test/voice.onnx' }),
    ).rejects.toThrow('connection lost')
    await new Promise((resolve) => {
      setTimeout(resolve, 20)
    })

    expect(fs.existsSync(dest)).toBe(false)
    expect(unhandled).toEqual([])
  })
})
