// Supplements: no update-service.contract.yaml exists for this module on purpose.
// Covers: the background check after a wake up runs only when the last successful check is at least a day old, and when
// it fails the status from before the check comes back, so an update that was already found stays offered. This is a
// Vitest fallback because contract yaml cannot express it: the module imports `app` and `shell` from `electron`,
// `#src/main/util/constants` reads `app.isPackaged` during module evaluation, and the behavior depends on the clock.
// The GitHub API is a stubbed `fetch`.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

vi.mock('electron', () => ({
  app: {
    getAppPath: vi.fn((): string => '/tmp/text-lantern-test'),
    getPath: vi.fn((): string => '/tmp/text-lantern-test'),
    isPackaged: false,
  },
  shell: {},
}))

vi.mock('#src/main/util/logger', () => {
  return { logger: () => ({ warn: () => undefined }) }
})

const { UpdateService } = await import('#src/main/business/service/update-service')
const { constant } = await import('#src/main/util/constants')

describe('UpdateService.checkIfStale', () => {
  const fetchMock = vi.fn<() => Promise<Response>>()

  beforeEach(() => {
    vi.useFakeTimers()
    vi.stubGlobal('fetch', fetchMock)
    fetchMock.mockImplementation(() => {
      return Promise.resolve(Response.json({ assets: [], html_url: 'https://example.test', tag_name: 'v999.0.0' }))
    })
  })

  afterEach(() => {
    vi.unstubAllGlobals()
    vi.useRealTimers()
  })

  it('checks when nothing was checked successfully yet', async () => {
    const service = new UpdateService()

    await service.checkIfStale()

    expect(fetchMock).toHaveBeenCalledTimes(1)
    expect(service.getStatus().state).toBe('updateAvailable')
  })

  it('skips a check until the last successful one is a day old', async () => {
    const service = new UpdateService()
    await service.checkNow()

    vi.advanceTimersByTime(constant().update.staleAfterMs - 1)
    await service.checkIfStale()
    expect(fetchMock).toHaveBeenCalledTimes(1)
    vi.advanceTimersByTime(1)
    await service.checkIfStale()

    expect(fetchMock).toHaveBeenCalledTimes(2)
  })

  it('keeps offering an update that was already found when the check fails', async () => {
    const service = new UpdateService()
    const found = await service.checkNow()
    vi.advanceTimersByTime(constant().update.staleAfterMs)
    fetchMock.mockRejectedValue(new Error('offline'))

    await service.checkIfStale()

    expect(fetchMock).toHaveBeenCalledTimes(2)
    expect(service.getStatus()).toEqual(found)
  })
})
