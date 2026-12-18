// Supplements: no selection.contract.yaml exists for this module on purpose.
// Covers: the macOS selection grab. Cmd+C is sent to the frontmost app: when it puts new text on the clipboard, that
// text is the selection; when it changes nothing because the app copies its selection by itself (Tmux Companion),
// the text already on the clipboard is the selection; for every other app an unchanged clipboard means nothing is
// selected. Cmd+C gets only a short window in an app that copies its selection itself, and the usual one everywhere
// else. Cmd+C is sent only once the modifier keys of the shortcut are released, because a still-held Shift or
// Option would turn it into another command. The previous clipboard content is restored after the grab, a denied Automation permission surfaces as
// SelectionPermissionError listing the missing permissions, and any other script failure as a plain error. This is a
// Vitest fallback because contract yaml cannot express it: the module imports `electron` (clipboard and
// systemPreferences, plus `#src/main/util/constants` reading `app.isPackaged` during module evaluation), and contract
// mocks intercept unit calls, not module-load property reads on an npm package. `child_process.execFile` is replaced,
// so no script runs and no keystroke is ever sent; the platform is pinned to macOS so `grab()` takes this path.
// When the clipboard also carries HTML, the text comes from its structure: a heading, a paragraph and a list item
// each become their own line, as long as the HTML keeps at least half of what the plain text carries.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { MacPermission } from '#src/shared/types'

const childProcessMock = vi.hoisted(() => {
  return { execFile: vi.fn() }
})

const clipboardMock = vi.hoisted(() => {
  return {
    read: vi.fn<() => Promise<Electron.ClipboardItem[]>>(),
    readText: vi.fn<() => Promise<string>>(),
    writeText: vi.fn<(text: string) => Promise<void>>(),
  }
})

const systemPreferencesMock = vi.hoisted(() => {
  return { isTrustedAccessibilityClient: vi.fn(() => true) }
})

const loggerMock = vi.hoisted(() => {
  return { warn: vi.fn() }
})

vi.mock('electron', () => ({
  app: {
    getAppPath: vi.fn((): string => '/tmp/text-lantern-test'),
    getPath: vi.fn((): string => '/tmp/text-lantern-test'),
    isPackaged: true,
  },
  clipboard: clipboardMock,
  systemPreferences: systemPreferencesMock,
}))

vi.mock('node:child_process', () => {
  return { execFile: childProcessMock.execFile }
})

vi.mock('#src/main/util/logger', () => {
  return { logger: () => loggerMock }
})

const { Selection, SelectionPermissionError } = await import('#src/main/lib/selection')
const { APP_NAME, constant } = await import('#src/main/util/constants')

type ExecFileCallback = (error: Error | null, stdout: string, stderr: string) => void

type ScriptRun = { stderr?: string; stdout?: string }

type ExecFileCall = [file: string, args: string[], callback: ExecFileCallback]

type FakeProcess = { stdin: { end: ReturnType<typeof vi.fn> } }

const originalPlatform = process.platform

const AUTOMATION_DENIED = 'execution error: Not authorized to send Apple events to System Events. (-1743)'

const copyAnswer = (params: { appBundleId?: string; hasPasteboardChanged: boolean }): string => {
  return JSON.stringify({ appBundleId: params.appBundleId ?? '', hasPasteboardChanged: params.hasPasteboardChanged })
}

const mockScriptRuns = (runs: ScriptRun[]): void => {
  const pending = [...runs]

  childProcessMock.execFile.mockImplementation((_file: string, _args: string[], callback: ExecFileCallback) => {
    const run = pending.shift()

    if (run?.stderr !== undefined) {
      callback(new Error(run.stderr), '', run.stderr)
    } else {
      callback(null, run?.stdout ?? '', '')
    }

    return { stdin: { end: vi.fn() } }
  })
}

const capturedCall = (index: number): ExecFileCall => {
  return childProcessMock.execFile.mock.calls[index] as unknown as ExecFileCall
}

const capturedScript = (index: number): string => {
  const fakeProcess = childProcessMock.execFile.mock.results[index]?.value as FakeProcess

  return fakeProcess.stdin.end.mock.calls[0]?.[0]
}

const clipboardItemWithHtml = (html: string): Electron.ClipboardItem => {
  return {
    getType: vi.fn(() => Promise.resolve(new Blob([html], { type: 'text/html' }))),
    types: ['text/html', 'text/plain'],
  } as unknown as Electron.ClipboardItem
}

describe('Selection.grab on macOS', () => {
  beforeEach(() => {
    Object.defineProperty(process, 'platform', { value: 'darwin' })
    clipboardMock.read.mockResolvedValue([])
    clipboardMock.readText.mockResolvedValue('')
    clipboardMock.writeText.mockResolvedValue(undefined)
    systemPreferencesMock.isTrustedAccessibilityClient.mockReturnValue(true)
    mockScriptRuns([{ stdout: copyAnswer({ appBundleId: 'com.apple.Safari', hasPasteboardChanged: false }) }])
  })

  afterEach(() => {
    Object.defineProperty(process, 'platform', { value: originalPlatform })
  })

  it('reads the text Cmd+C put on the clipboard and restores the previous content', async () => {
    mockScriptRuns([{ stdout: copyAnswer({ appBundleId: 'com.apple.Safari', hasPasteboardChanged: true }) }])
    clipboardMock.readText.mockResolvedValueOnce('earlier copy').mockResolvedValueOnce('  newly selected text  ')

    await expect(new Selection().grab()).resolves.toBe('newly selected text')
    expect(clipboardMock.writeText).toHaveBeenCalledExactlyOnceWith('earlier copy')
  })

  it('reads the text from the structure of the HTML the frontmost app put on the clipboard', async () => {
    mockScriptRuns([{ stdout: copyAnswer({ appBundleId: 'com.google.Chrome', hasPasteboardChanged: true }) }])
    clipboardMock.readText
      .mockResolvedValueOnce('earlier copy')
      .mockResolvedValueOnce('Why choose us\nFirst benefit\nSecond benefit')
    clipboardMock.read.mockResolvedValue([
      clipboardItemWithHtml('<h2>Why choose us</h2><ul><li>First benefit</li><li>Second benefit</li></ul>'),
    ])

    await expect(new Selection().grab()).resolves.toBe('Why choose us\n\n\u2022 First benefit\n\u2022 Second benefit')
    expect(clipboardMock.writeText).toHaveBeenCalledExactlyOnceWith('earlier copy')
  })

  it('reads the plain text when the HTML on the clipboard lost most of it', async () => {
    mockScriptRuns([{ stdout: copyAnswer({ appBundleId: 'com.apple.Safari', hasPasteboardChanged: true }) }])
    clipboardMock.readText.mockResolvedValueOnce('').mockResolvedValueOnce('A plain text selection with many words')
    clipboardMock.read.mockResolvedValue([clipboardItemWithHtml('<p>Short</p>')])

    await expect(new Selection().grab()).resolves.toBe('A plain text selection with many words')
  })

  it('reads the plain text when the HTML on the clipboard cannot be read', async () => {
    mockScriptRuns([{ stdout: copyAnswer({ appBundleId: 'com.apple.Safari', hasPasteboardChanged: true }) }])
    clipboardMock.readText.mockResolvedValueOnce('').mockResolvedValueOnce('fallback text')
    clipboardMock.read.mockRejectedValue(new Error('clipboard busy'))

    await expect(new Selection().grab()).resolves.toBe('fallback text')
  })

  it('reads the text already on the clipboard when the app copies its selection itself and Cmd+C changes nothing', async () => {
    mockScriptRuns([{ stdout: copyAnswer({ appBundleId: 'com.tmux-companion.app', hasPasteboardChanged: false }) }])
    clipboardMock.readText.mockResolvedValue('  text selected in the companion  ')

    await expect(new Selection().grab()).resolves.toBe('text selected in the companion')
    expect(clipboardMock.readText).toHaveBeenCalledTimes(1)
    expect(clipboardMock.writeText).toHaveBeenCalledExactlyOnceWith('  text selected in the companion  ')
  })

  it('reads nothing when the app copies its selection itself but the clipboard is empty', async () => {
    mockScriptRuns([{ stdout: copyAnswer({ appBundleId: 'com.tmux-companion.app', hasPasteboardChanged: false }) }])

    await expect(new Selection().grab()).resolves.toBe('')
    expect(clipboardMock.writeText).not.toHaveBeenCalled()
  })

  it('reads nothing when the script answer cannot be understood', async () => {
    mockScriptRuns([{ stdout: 'not json at all' }])
    clipboardMock.readText.mockResolvedValue('copied an hour ago')

    await expect(new Selection().grab()).resolves.toBe('')
    expect(clipboardMock.writeText).toHaveBeenCalledExactlyOnceWith('copied an hour ago')
  })

  it('reads nothing when the script answer lacks the pasteboard outcome', async () => {
    mockScriptRuns([{ stdout: JSON.stringify({ appBundleId: 'com.apple.Safari' }) }])
    clipboardMock.readText.mockResolvedValue('copied an hour ago')

    await expect(new Selection().grab()).resolves.toBe('')
  })

  it('gives Cmd+C a short window in an app that copies its selection itself, and the usual one everywhere else, after the shortcut modifiers are released', async () => {
    mockScriptRuns([{ stdout: copyAnswer({ appBundleId: 'com.tmux-companion.app', hasPasteboardChanged: false }) }])
    clipboardMock.readText.mockResolvedValue('text selected in the companion')

    await new Selection().grab()

    const { copyPollStepMs, copyTimeoutMs, modifierReleaseTimeoutMs, selfCopyingApp } = constant().textSelection
    const [file, args] = capturedCall(0)
    const script = capturedScript(0)
    expect(file).toBe('osascript')
    expect(args).toEqual([
      '-l',
      'JavaScript',
      '-',
      String(copyTimeoutMs),
      String(selfCopyingApp.copyTimeoutMs),
      String(copyPollStepMs / 1000),
      String(modifierReleaseTimeoutMs),
      'com.tmux-companion.app',
    ])
    expect(script).toContain("ObjC.import('AppKit')")
    expect(script).toContain("Application('System Events').keystroke('c', { using: 'command down' })")
    expect(script).toContain('const timeoutMs = isSelfCopyingApp ? selfCopyingTimeoutMs : defaultTimeoutMs')
    expect(script).toContain('while (Date.now() - startedAt < timeoutMs)')
    expect(script).toContain('Number(pasteboard.changeCount) > priorCount')
    expect(script).toContain('$.CGEventSourceFlagsState($.kCGEventSourceStateHIDSystemState)')
    expect(script.indexOf('waitForModifierRelease()')).toBeLessThan(script.indexOf("Application('System Events')"))
    expect(selfCopyingApp.copyTimeoutMs).toBeLessThan(copyTimeoutMs)
  })

  it('prefers what Cmd+C copied over the earlier clipboard content in an app that copies its selection itself', async () => {
    mockScriptRuns([{ stdout: copyAnswer({ appBundleId: 'com.tmux-companion.app', hasPasteboardChanged: true }) }])
    clipboardMock.readText.mockResolvedValueOnce('earlier copy').mockResolvedValueOnce('new selection in the companion')

    await expect(new Selection().grab()).resolves.toBe('new selection in the companion')
    expect(clipboardMock.writeText).toHaveBeenCalledExactlyOnceWith('earlier copy')
  })

  it('reads nothing when Cmd+C changes nothing in any other app', async () => {
    clipboardMock.readText.mockResolvedValue('copied an hour ago')

    await expect(new Selection().grab()).resolves.toBe('')
    expect(clipboardMock.writeText).toHaveBeenCalledExactlyOnceWith('copied an hour ago')
  })

  it('reads nothing when Cmd+C changes nothing and the frontmost app has no bundle identifier', async () => {
    clipboardMock.readText.mockResolvedValue('copied an hour ago')

    await expect(new Selection().grab()).resolves.toBe('')
  })

  it('leaves the clipboard untouched when it was empty before the grab', async () => {
    await expect(new Selection().grab()).resolves.toBe('')
    expect(clipboardMock.writeText).not.toHaveBeenCalled()
  })

  it('reports the missing permissions when System Events is not allowed to send Cmd+C', async () => {
    mockScriptRuns([{ stderr: AUTOMATION_DENIED }, { stderr: AUTOMATION_DENIED }])
    systemPreferencesMock.isTrustedAccessibilityClient.mockReturnValue(false)

    const grab = new Selection().grab()

    await expect(grab).rejects.toBeInstanceOf(SelectionPermissionError)
    await expect(grab).rejects.toMatchObject({
      missingMacPermissions: [MacPermission.ACCESSIBILITY, MacPermission.AUTOMATION],
    })
    expect(capturedCall(1)[1]).toEqual([])
    expect(clipboardMock.writeText).not.toHaveBeenCalled()
  })

  it('lists only the permissions that are actually missing', async () => {
    mockScriptRuns([{ stderr: AUTOMATION_DENIED }, { stdout: 'Finder\n' }])

    await expect(new Selection().grab()).rejects.toMatchObject({ missingMacPermissions: [] })
  })

  it('reports any other script failure with the script error', async () => {
    mockScriptRuns([{ stderr: 'execution error: some other problem (-2700)' }])

    await expect(new Selection().grab()).rejects.toThrow(
      `${APP_NAME} could not copy the selection. execution error: some other problem (-2700)`,
    )
    expect(clipboardMock.writeText).not.toHaveBeenCalled()
  })
})
