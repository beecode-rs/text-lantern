import { vi } from 'vitest'

export class FakeAudioContext {
  static INSTANCES: FakeAudioContext[] = []

  currentTime = 0
  destination = {}
  sources: { onended: (() => void) | null }[] = []
  resume = vi.fn(() => {
    return Promise.resolve()
  })

  suspend = vi.fn(() => {
    return Promise.resolve()
  })

  constructor() {
    FakeAudioContext.INSTANCES.push(this)
  }

  createGain(): object {
    return {
      connect: vi.fn(),
      gain: { exponentialRampToValueAtTime: vi.fn(), setValueAtTime: vi.fn(), value: 0 },
    }
  }

  createBuffer(_channels: number, length: number, sampleRate: number): object {
    return { copyToChannel: vi.fn(), duration: length / sampleRate }
  }

  createBufferSource(): object {
    const source = { buffer: null, connect: vi.fn(), onended: null, start: vi.fn(), stop: vi.fn() }
    this.sources.push(source)

    return source
  }

  createOscillator(): object {
    return { connect: vi.fn(), frequency: { value: 0 }, start: vi.fn(), stop: vi.fn(), type: 'sine' }
  }
}
