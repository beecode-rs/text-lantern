// Supplements: no speech.contract.yaml exists for this module on purpose.
// Covers: MacOsSpeech parsing of the `say -v ?` voice list and of the macOS Spoken Content preferences plist,
// matching of the system voice between the two, voice discovery (dedupe, system voice first, cache lifetime, retry
// after a failure, no-op off macOS) and the handling of the `say` process: it is started before the text is known and
// reused when voice and rate match, its WAV output is tailed for audio (header skipped, bytes in order, final flush on
// exit), failures surface as the process stderr, and cancel stops everything. This is a Vitest fallback because contract
// yaml cannot express it: the module transitively imports `electron` (`#src/main/util/constants` reads `app.isPackaged`
// during module evaluation), and contract mocks intercept unit calls, not module-load property reads on an npm package.
// `vi.mock` is hoisted above the imports by Vitest, keeping this test Node-runnable. Protected members are exposed
// through a test subclass; `child_process.spawn` is replaced and the fake `say` output is written by the test itself, so
// no `say` process is ever started and no audio is ever played.
import { type ChildProcess } from 'node:child_process'
import { EventEmitter } from 'node:events'
import fs from 'node:fs'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import type { MacOsVoice } from '#src/main/lib/mac-os/speech'

const childProcessMock = vi.hoisted(() => {
  return { execFile: vi.fn(), spawn: vi.fn() }
})

const loggerMock = vi.hoisted(() => {
  return { warn: vi.fn() }
})

const osUtilMock = vi.hoisted(() => {
  return { resolvePlatform: vi.fn((): string => 'MACOS') }
})

vi.mock('electron', () => ({
  app: {
    getAppPath: vi.fn((): string => '/tmp/text-lantern-test'),
    getPath: vi.fn((): string => '/tmp/text-lantern-test'),
    isPackaged: false,
  },
}))

vi.mock('node:child_process', () => {
  return { execFile: childProcessMock.execFile, spawn: childProcessMock.spawn }
})

vi.mock('#src/main/util/logger', () => {
  return { logger: () => loggerMock }
})

vi.mock('#src/main/util/os-util', () => {
  return { osUtil: osUtilMock }
})

const { MacOsSpeech } = await import('#src/main/lib/mac-os/speech')
const { constant } = await import('#src/main/util/constants')

type MacOsSpeechInstance = InstanceType<typeof MacOsSpeech>

type SayCallback = (error: Error | null, stdout: string, stderr: string) => void

type DiscoveryCall = [commandPath: string, args: string[], callback: SayCallback]

type ParsedSystemVoice = { name: string; rateWpm: number | undefined }

type FakeProcess = ChildProcess & {
  exitCode: number | null
  kill: ReturnType<typeof vi.fn>
  signalCode: NodeJS.Signals | null
  stdin: { end: ReturnType<typeof vi.fn>; on: ReturnType<typeof vi.fn> }
  stderr: EventEmitter
}

type SpeakingRun = {
  fakeProcess: FakeProcess
  filePath: string
  onChunk: ReturnType<typeof vi.fn>
  speaking: Promise<void>
}

class TestMacOsSpeech extends MacOsSpeech {
  parseVoiceListForTest(params: { output: string; systemVoiceName: string | undefined }): MacOsVoice[] {
    return this._parseVoiceList(params)
  }

  parseSystemVoiceForTest(params: { xml: string }): ParsedSystemVoice | undefined {
    return this._parseSystemVoice(params)
  }

  isSystemVoiceNameForTest(params: { listedName: string; selectedName: string | undefined }): boolean {
    return this._isSystemVoiceName(params)
  }

  neutralizeEmbeddedCommandsForTest(text: string): string {
    return this._neutralizeEmbeddedCommands(text)
  }

  speechErrorMessageForTest(params: { error: Error; stderr: string }): string {
    return this._speechErrorMessage(params)
  }
}

const SAY_COMMAND = constant().macOsSpeech.sayCommandPath
const DEFAULTS_COMMAND = constant().macOsSpeech.defaultsCommandPath
const SYSTEM_VOICE = 'Samantha (English (US))'

const VOICE_LIST_LINE = (name: string, locale: string): string => {
  return `${name.padEnd(20)} ${locale}    # Hello! My name is ${name}.`
}

const VOICE_LIST_OUTPUT = [
  VOICE_LIST_LINE('Albert', 'en_US'),
  VOICE_LIST_LINE('Daniel (English (UK))', 'en_GB'),
  VOICE_LIST_LINE('Flo (English (UK))', 'en_GB'),
  VOICE_LIST_LINE('Amélie', 'fr_CA'),
  VOICE_LIST_LINE('Karen', 'en_AU'),
  VOICE_LIST_LINE(SYSTEM_VOICE, 'en_US'),
  VOICE_LIST_LINE(SYSTEM_VOICE, 'en_US'),
  VOICE_LIST_LINE('Soumya', 'kn_IN'),
  VOICE_LIST_LINE('Majed', 'ar_001'),
].join('\n')

const PLIST_OPEN = '<?xml version="1.0" encoding="UTF-8"?>\n<plist version="1.0">\n<dict>\n'
const PLIST_CLOSE = '</dict>\n</plist>\n'
const SYSTEM_VOICE_KEYS =
  '\t<key>SelectedVoiceCreator</key>\n\t<integer>875705394</integer>\n' +
  '\t<key>SelectedVoiceID</key>\n\t<integer>1316653039</integer>\n' +
  '\t<key>SelectedVoiceName</key>\n\t<string>Samantha</string>\n'
const RATE_OF_ANOTHER_VOICE =
  '\t<array>\n\t\t<integer>875705394</integer>\n\t\t<integer>3983266621</integer>\n\t\t<integer>232</integer>\n\t</array>\n'
const RATE_OF_SYSTEM_VOICE =
  '\t<array>\n\t\t<integer>875705394</integer>\n\t\t<integer>1316653039</integer>\n\t\t<integer>203</integer>\n\t</array>\n'
const SPOKEN_CONTENT_PLIST =
  PLIST_OPEN +
  SYSTEM_VOICE_KEYS +
  '\t<key>VoiceRateDataArray</key>\n<array>\n' +
  RATE_OF_ANOTHER_VOICE +
  RATE_OF_SYSTEM_VOICE +
  '</array>\n' +
  PLIST_CLOSE

const createFakeProcess = (): FakeProcess => {
  const fakeProcess = new EventEmitter() as unknown as FakeProcess
  Object.assign(fakeProcess, {
    exitCode: null,
    kill: vi.fn(),
    signalCode: null,
    stdin: { end: vi.fn(), on: vi.fn() },
    stderr: new EventEmitter(),
  })

  return fakeProcess
}

const mockCommandOutputs = (outputs: Record<string, string | Error>): void => {
  childProcessMock.execFile.mockImplementation(
    (commandPath: string, _args: string[], callback: SayCallback): ChildProcess => {
      const output = outputs[commandPath]
      if (output instanceof Error) {
        callback(output, '', '')
      } else {
        callback(null, output ?? '', '')
      }

      return createFakeProcess()
    },
  )
}

const createSayWavHeader = (): Buffer => {
  const header = Buffer.alloc(4096)
  header.write('RIFF', 0, 'latin1')
  header.write('WAVE', 8, 'latin1')
  header.write('JUNK', 12, 'latin1')
  header.writeUInt32LE(28, 16)
  header.write('fmt ', 48, 'latin1')
  header.writeUInt32LE(16, 52)
  header.writeUInt16LE(1, 56)
  header.writeUInt16LE(1, 58)
  header.writeUInt32LE(22050, 60)
  header.writeUInt32LE(44100, 64)
  header.writeUInt16LE(2, 68)
  header.writeUInt16LE(16, 70)
  header.write('FLLR', 72, 'latin1')
  header.writeUInt32LE(4008, 76)
  header.write('data', 4088, 'latin1')

  return header
}

const createMinimalWavHeader = (params: {
  bitsPerSample?: number
  channels?: number
  sampleRateHz?: number
}): Buffer => {
  const header = Buffer.alloc(44)
  header.write('RIFF', 0, 'latin1')
  header.write('WAVE', 8, 'latin1')
  header.write('fmt ', 12, 'latin1')
  header.writeUInt32LE(16, 16)
  header.writeUInt16LE(1, 20)
  header.writeUInt16LE(params.channels ?? 1, 22)
  header.writeUInt32LE(params.sampleRateHz ?? 22050, 24)
  header.writeUInt32LE(44100, 28)
  header.writeUInt16LE(2, 32)
  header.writeUInt16LE(params.bitsPerSample ?? 16, 34)
  header.write('data', 36, 'latin1')

  return header
}

const flushMicrotasks = async (): Promise<void> => {
  await new Promise<void>((resolve) => {
    setImmediate(resolve)
  })
}

const runNextFilePoll = async (): Promise<void> => {
  await vi.advanceTimersByTimeAsync(constant().macOsSpeech.filePollIntervalMs)
  await flushMicrotasks()
}

const spawnArgs = (index: number): string[] => {
  return childProcessMock.spawn.mock.calls[index]?.[1] as string[]
}

const exitProcess = (fakeProcess: FakeProcess, code: number): void => {
  fakeProcess.exitCode = code
  fakeProcess.emit('close', code)
}

const killProcess = (fakeProcess: FakeProcess): void => {
  fakeProcess.signalCode = 'SIGTERM'
  fakeProcess.emit('close', null)
}

const startSynthesizing = async (params: {
  speech: MacOsSpeechInstance
  text?: string
  voice?: string
}): Promise<SpeakingRun> => {
  const fakeProcess = createFakeProcess()
  const onChunk = vi.fn()
  childProcessMock.spawn.mockImplementation(() => {
    return fakeProcess
  })
  const speaking = params.speech.synthesize({
    onChunk,
    rateWpm: 203,
    text: params.text ?? 'Hello there.',
    voice: params.voice ?? SYSTEM_VOICE,
  })
  await flushMicrotasks()
  const spawnCall = childProcessMock.spawn.mock.calls.at(-1) as unknown as [string, string[]]
  const filePath = spawnCall[1][spawnCall[1].indexOf('-o') + 1] ?? ''

  return { fakeProcess, filePath, onChunk, speaking }
}

const discoveryCommands = (): string[] => {
  return childProcessMock.execFile.mock.calls.map((call) => {
    return String((call as unknown as DiscoveryCall)[0])
  })
}

describe('MacOsSpeech._isSystemVoiceName', () => {
  it('matches the listed name against the root name stored in the preferences', () => {
    const speech = new TestMacOsSpeech()

    expect(speech.isSystemVoiceNameForTest({ listedName: SYSTEM_VOICE, selectedName: 'Samantha' })).toBe(true)

    expect(speech.isSystemVoiceNameForTest({ listedName: 'Karen', selectedName: 'Karen' })).toBe(true)
  })

  it('does not match another voice, a mere name prefix, or nothing at all', () => {
    const speech = new TestMacOsSpeech()

    expect(speech.isSystemVoiceNameForTest({ listedName: 'Karen', selectedName: 'Samantha' })).toBe(false)

    expect(speech.isSystemVoiceNameForTest({ listedName: 'Samanthas Friend', selectedName: 'Samantha' })).toBe(false)

    expect(speech.isSystemVoiceNameForTest({ listedName: SYSTEM_VOICE, selectedName: undefined })).toBe(false)
  })
})

describe('MacOsSpeech._parseVoiceList', () => {
  it('returns no voices for empty output', () => {
    expect(new TestMacOsSpeech().parseVoiceListForTest({ output: '', systemVoiceName: undefined })).toEqual([])
  })

  it('parses name, locale and language from a single line', () => {
    const voices = new TestMacOsSpeech().parseVoiceListForTest({
      output: VOICE_LIST_LINE('Albert', 'en_US'),
      systemVoiceName: undefined,
    })

    expect(voices).toEqual([{ isSystemVoice: false, lang: 'en', locale: 'en_US', name: 'Albert' }])
  })

  it('keeps names with spaces and parentheses, and accented letters', () => {
    const voices = new TestMacOsSpeech().parseVoiceListForTest({
      output: [VOICE_LIST_LINE('Daniel (English (UK))', 'en_GB'), VOICE_LIST_LINE('Amélie', 'fr_CA')].join('\n'),
      systemVoiceName: undefined,
    })

    expect(voices.map((voice) => voice.name)).toEqual(['Daniel (English (UK))', 'Amélie'])
    expect(voices[0]?.locale).toBe('en_GB')
    expect(voices[1]).toEqual({ isSystemVoice: false, lang: 'fr', locale: 'fr_CA', name: 'Amélie' })
  })

  it('reads the language from a locale with a three-letter language or a numeric region', () => {
    const voices = new TestMacOsSpeech().parseVoiceListForTest({
      output: [VOICE_LIST_LINE('Soumya', 'kn_IN'), VOICE_LIST_LINE('Majed', 'ar_001')].join('\n'),
      systemVoiceName: undefined,
    })

    expect(voices.map((voice) => voice.lang)).toEqual(['ar', 'kn'])
  })

  it('lists a voice under the app language when macOS labels it with a different code', () => {
    const voices = new TestMacOsSpeech().parseVoiceListForTest({
      output: [VOICE_LIST_LINE('Nora', 'nb_NO'), VOICE_LIST_LINE('Nynorsk Voice', 'nn_NO')].join('\n'),
      systemVoiceName: undefined,
    })

    expect(voices.map((voice) => voice.lang)).toEqual(['no', 'no'])
    expect(voices[0]?.locale).toBe('nb_NO')
    expect(voices[1]?.locale).toBe('nn_NO')
  })

  it('skips lines that hold no voice locale', () => {
    const voices = new TestMacOsSpeech().parseVoiceListForTest({
      output: 'Voices\nnot a voice line\n',
      systemVoiceName: undefined,
    })

    expect(voices).toEqual([])
  })

  it('removes duplicated lines, keeping one entry per name', () => {
    const line = VOICE_LIST_LINE('Karen', 'en_AU')
    const voices = new TestMacOsSpeech().parseVoiceListForTest({
      output: [line, line].join('\n'),
      systemVoiceName: undefined,
    })

    expect(voices).toEqual([{ isSystemVoice: false, lang: 'en', locale: 'en_AU', name: 'Karen' }])
  })

  it('puts the system voice first, flags it, and sorts the rest by language then name', () => {
    const voices = new TestMacOsSpeech().parseVoiceListForTest({
      output: VOICE_LIST_OUTPUT,
      systemVoiceName: 'Samantha',
    })

    expect(voices.map((voice) => voice.name)).toEqual([
      SYSTEM_VOICE,
      'Majed',
      'Albert',
      'Daniel (English (UK))',
      'Flo (English (UK))',
      'Karen',
      'Amélie',
      'Soumya',
    ])
    expect(voices[0]).toEqual({ isSystemVoice: true, lang: 'en', locale: 'en_US', name: SYSTEM_VOICE })
    expect(voices.filter((voice) => voice.isSystemVoice)).toHaveLength(1)
    expect(voices[1]).toEqual({ isSystemVoice: false, lang: 'ar', locale: 'ar_001', name: 'Majed' })
  })

  it('leaves every voice unflagged when no system voice is known', () => {
    const voices = new TestMacOsSpeech().parseVoiceListForTest({
      output: VOICE_LIST_OUTPUT,
      systemVoiceName: 'Nobody',
    })

    expect(voices.some((voice) => voice.isSystemVoice)).toBe(false)
  })
})

describe('MacOsSpeech._parseSystemVoice', () => {
  it('reads the system voice together with the rate configured for it in Spoken Content', () => {
    expect(new TestMacOsSpeech().parseSystemVoiceForTest({ xml: SPOKEN_CONTENT_PLIST })).toEqual({
      name: 'Samantha',
      rateWpm: 203,
    })
  })

  it('returns undefined when the preferences hold no system voice', () => {
    expect(new TestMacOsSpeech().parseSystemVoiceForTest({ xml: '' })).toBeUndefined()

    expect(new TestMacOsSpeech().parseSystemVoiceForTest({ xml: PLIST_OPEN + PLIST_CLOSE })).toBeUndefined()
  })

  it('returns the system voice without a rate when the rate slider was never moved', () => {
    const xml = PLIST_OPEN + SYSTEM_VOICE_KEYS + PLIST_CLOSE

    expect(new TestMacOsSpeech().parseSystemVoiceForTest({ xml })).toEqual({ name: 'Samantha', rateWpm: undefined })
  })

  it('returns no rate when the configured rates belong only to other voices', () => {
    const xml =
      PLIST_OPEN +
      SYSTEM_VOICE_KEYS +
      '\t<key>VoiceRateDataArray</key>\n<array>\n' +
      RATE_OF_ANOTHER_VOICE +
      '</array>\n' +
      PLIST_CLOSE

    expect(new TestMacOsSpeech().parseSystemVoiceForTest({ xml })).toEqual({ name: 'Samantha', rateWpm: undefined })
  })
})

describe('MacOsSpeech._neutralizeEmbeddedCommands', () => {
  it('breaks the double bracket that opens an embedded speech command', () => {
    expect(new TestMacOsSpeech().neutralizeEmbeddedCommandsForTest('if [[ -d x ]]; then')).toBe('if [ [ -d x ]]; then')

    expect(new TestMacOsSpeech().neutralizeEmbeddedCommandsForTest('[[[rate 400]]')).toBe('[ [[rate 400]]')
  })

  it('leaves text without the command opener untouched', () => {
    expect(new TestMacOsSpeech().neutralizeEmbeddedCommandsForTest('a [ bracket ] and [not closed')).toBe(
      'a [ bracket ] and [not closed',
    )
  })
})

describe('MacOsSpeech._speechErrorMessage', () => {
  it('prefers the trimmed stderr of the failed process', () => {
    const message = new TestMacOsSpeech().speechErrorMessageForTest({
      error: new Error('x'),
      stderr: '  no audio device \n',
    })

    expect(message).toBe('macOS could not speak the text. no audio device')
  })

  it('cuts a long crash report down to an excerpt', () => {
    const stderr = 'libc++abi: terminating due to uncaught exception of type std::logic_error'.repeat(10)
    const message = new TestMacOsSpeech().speechErrorMessageForTest({ error: new Error('x'), stderr })

    expect(message).toBe(
      `macOS could not speak the text. ${stderr.slice(0, constant().macOsSpeech.stderrExcerptChars)}`,
    )
  })

  it('falls back to the process error when stderr is empty', () => {
    const message = new TestMacOsSpeech().speechErrorMessageForTest({ error: new Error('spawn ENOENT'), stderr: '' })

    expect(message).toBe('macOS could not speak the text. spawn ENOENT')
  })
})

describe('MacOsSpeech.loadVoices', () => {
  beforeEach(() => {
    osUtilMock.resolvePlatform.mockReturnValue('MACOS')
  })

  it('lists the installed voices and marks the system voice of this Mac', async () => {
    mockCommandOutputs({ [DEFAULTS_COMMAND]: SPOKEN_CONTENT_PLIST, [SAY_COMMAND]: VOICE_LIST_OUTPUT })
    const speech = new MacOsSpeech()

    await speech.loadVoices()

    expect(speech.voices()[0]).toEqual({ isSystemVoice: true, lang: 'en', locale: 'en_US', name: SYSTEM_VOICE })
    expect(speech.hasVoice({ name: 'Karen' })).toBe(true)
    expect(speech.hasVoice({ name: 'Not Installed' })).toBe(false)
    expect(childProcessMock.execFile).toHaveBeenCalledTimes(2)
  })

  it('still lists voices, without a system voice, when the preferences cannot be read', async () => {
    mockCommandOutputs({ [DEFAULTS_COMMAND]: new Error('domain not found'), [SAY_COMMAND]: VOICE_LIST_OUTPUT })
    const speech = new MacOsSpeech()

    await speech.loadVoices()

    expect(speech.voices()).toHaveLength(8)
    expect(speech.voices().some((voice) => voice.isSystemVoice)).toBe(false)
    expect(speech.defaultSpeechRateWpm({ voice: SYSTEM_VOICE })).toBe(constant().macOsSpeech.defaultRateWpm)
  })

  it('uses the Spoken Content rate for the system voice and the default rate for every other voice', async () => {
    mockCommandOutputs({ [DEFAULTS_COMMAND]: SPOKEN_CONTENT_PLIST, [SAY_COMMAND]: VOICE_LIST_OUTPUT })
    const speech = new MacOsSpeech()
    await speech.loadVoices()

    expect(speech.defaultSpeechRateWpm({ voice: SYSTEM_VOICE })).toBe(203)

    expect(speech.defaultSpeechRateWpm({ voice: 'Karen' })).toBe(constant().macOsSpeech.defaultRateWpm)
  })

  it('discovers once for concurrent callers', async () => {
    mockCommandOutputs({ [DEFAULTS_COMMAND]: '', [SAY_COMMAND]: VOICE_LIST_OUTPUT })
    const speech = new MacOsSpeech()

    await Promise.all([speech.loadVoices(), speech.loadVoices(), speech.loadVoices()])

    expect(childProcessMock.execFile).toHaveBeenCalledTimes(2)
  })

  it('reuses the voice list within its lifetime and rediscovers after it', async () => {
    vi.useFakeTimers({ toFake: ['Date'] })
    try {
      mockCommandOutputs({ [DEFAULTS_COMMAND]: '', [SAY_COMMAND]: VOICE_LIST_OUTPUT })
      const speech = new MacOsSpeech()
      await speech.loadVoices()
      await speech.loadVoices()

      expect(childProcessMock.execFile).toHaveBeenCalledTimes(2)

      vi.setSystemTime(Date.now() + constant().macOsSpeech.voiceListTtlMs + 1)
      await speech.loadVoices()

      expect(childProcessMock.execFile).toHaveBeenCalledTimes(4)
    } finally {
      vi.useRealTimers()
    }
  })

  it('logs a failed discovery and lets the next call retry', async () => {
    mockCommandOutputs({ [SAY_COMMAND]: new Error('say not found') })
    const speech = new MacOsSpeech()

    await expect(speech.loadVoices()).resolves.toBeUndefined()

    expect(speech.voices()).toEqual([])
    expect(loggerMock.warn).toHaveBeenCalledTimes(1)

    mockCommandOutputs({ [DEFAULTS_COMMAND]: '', [SAY_COMMAND]: VOICE_LIST_OUTPUT })
    await speech.loadVoices()

    expect(speech.voices()).toHaveLength(8)
  })

  it('does nothing off macOS', async () => {
    osUtilMock.resolvePlatform.mockReturnValue('LINUX')
    const speech = new MacOsSpeech()

    expect(speech.isSupported()).toBe(false)

    await speech.loadVoices()

    expect(childProcessMock.execFile).not.toHaveBeenCalled()
    expect(speech.voices()).toEqual([])
  })
})

describe('MacOsSpeech.ensureVoiceInstalled', () => {
  beforeEach(() => {
    osUtilMock.resolvePlatform.mockReturnValue('MACOS')
    mockCommandOutputs({ [DEFAULTS_COMMAND]: SPOKEN_CONTENT_PLIST, [SAY_COMMAND]: VOICE_LIST_OUTPUT })
  })

  it('accepts a voice straight from the known voice list, even when the list is older than its lifetime', async () => {
    vi.useFakeTimers({ toFake: ['Date'] })
    try {
      const speech = new MacOsSpeech()
      await speech.loadVoices()
      vi.setSystemTime(Date.now() + constant().macOsSpeech.voiceListTtlMs + 1000)
      childProcessMock.execFile.mockClear()

      await expect(speech.ensureVoiceInstalled({ voice: SYSTEM_VOICE })).resolves.toBeUndefined()

      expect(childProcessMock.execFile).not.toHaveBeenCalled()
    } finally {
      vi.useRealTimers()
    }
  })

  it('refuses a voice that is not installed, after one fresh lookup', async () => {
    const speech = new MacOsSpeech()
    await speech.loadVoices()
    childProcessMock.execFile.mockClear()

    await expect(speech.ensureVoiceInstalled({ voice: 'Not Installed' })).rejects.toThrow(
      'Voice "Not Installed" is not installed on this Mac.',
    )
    expect(discoveryCommands()).toEqual([SAY_COMMAND, DEFAULTS_COMMAND])
  })

  it('picks up a voice installed meanwhile', async () => {
    mockCommandOutputs({ [DEFAULTS_COMMAND]: '', [SAY_COMMAND]: VOICE_LIST_LINE('Albert', 'en_US') })
    const speech = new MacOsSpeech()
    await speech.loadVoices()
    mockCommandOutputs({ [DEFAULTS_COMMAND]: '', [SAY_COMMAND]: VOICE_LIST_OUTPUT })

    await expect(speech.ensureVoiceInstalled({ voice: 'Karen' })).resolves.toBeUndefined()

    expect(speech.hasVoice({ name: 'Karen' })).toBe(true)
  })

  it('refuses off macOS without looking at voices', async () => {
    osUtilMock.resolvePlatform.mockReturnValue('LINUX')

    await expect(new MacOsSpeech().ensureVoiceInstalled({ voice: SYSTEM_VOICE })).rejects.toThrow(
      'macOS voices are only available on macOS.',
    )
    expect(childProcessMock.execFile).not.toHaveBeenCalled()
  })
})

describe('MacOsSpeech.synthesize', () => {
  let speech: MacOsSpeechInstance

  beforeEach(async () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] })
    osUtilMock.resolvePlatform.mockReturnValue('MACOS')
    mockCommandOutputs({ [DEFAULTS_COMMAND]: SPOKEN_CONTENT_PLIST, [SAY_COMMAND]: VOICE_LIST_OUTPUT })
    speech = new MacOsSpeech()
    await speech.loadVoices()
    childProcessMock.execFile.mockClear()
  })

  afterEach(() => {
    vi.useRealTimers()
  })

  it('refuses to speak off macOS', async () => {
    osUtilMock.resolvePlatform.mockReturnValue('LINUX')

    await expect(
      speech.synthesize({ onChunk: vi.fn(), rateWpm: 180, text: 'Hello', voice: SYSTEM_VOICE }),
    ).rejects.toThrow('macOS voices are only available on macOS.')
    expect(childProcessMock.spawn).not.toHaveBeenCalled()
  })

  it('runs say with the voice, the rate, the output file and the PCM format as arguments and the text on stdin', async () => {
    const run = await startSynthesizing({ speech, text: 'if [[ -d x ]]; then' })
    const [commandPath, args] = childProcessMock.spawn.mock.calls[0] as unknown as [string, string[]]

    expect(commandPath).toBe(SAY_COMMAND)
    expect(args).toEqual([
      '-v',
      SYSTEM_VOICE,
      '-r',
      '203',
      '-o',
      expect.stringContaining(`text-lantern-speech-${String(process.pid)}-`) as string,
      `--data-format=${constant().macOsSpeech.outputDataFormat}`,
    ])
    expect(run.filePath).toBe(args[5])
    expect(vi.mocked(run.fakeProcess.stdin.end)).toHaveBeenCalledWith('if [ [ -d x ]]; then')

    await speech.cancel()
  })

  it('streams the audio say writes after its padded WAV header, in the order it arrives', async () => {
    const run = await startSynthesizing({ speech })
    const firstAudio = Buffer.alloc(8000, 1)
    const secondAudio = Buffer.alloc(4096, 2)
    fs.writeFileSync(run.filePath, Buffer.concat([createSayWavHeader(), firstAudio]))

    await runNextFilePoll()

    expect(run.onChunk).toHaveBeenCalledTimes(1)
    expect(run.onChunk).toHaveBeenCalledWith(firstAudio)

    fs.appendFileSync(run.filePath, secondAudio)
    await runNextFilePoll()

    expect(run.onChunk).toHaveBeenLastCalledWith(secondAudio)

    await speech.cancel()
  })

  it('finds the audio in a WAV file whose header is not padded', async () => {
    const run = await startSynthesizing({ speech })
    const audio = Buffer.alloc(100, 7)
    fs.writeFileSync(run.filePath, Buffer.concat([createMinimalWavHeader({}), audio]))

    await runNextFilePoll()

    expect(run.onChunk).toHaveBeenCalledWith(audio)

    await speech.cancel()
  })

  it('waits with the audio until the whole WAV header has arrived', async () => {
    const run = await startSynthesizing({ speech })
    const header = createSayWavHeader()
    const audio = Buffer.alloc(64, 3)
    fs.writeFileSync(run.filePath, header.subarray(0, 100))

    await runNextFilePoll()
    fs.appendFileSync(run.filePath, header.subarray(100))
    await runNextFilePoll()

    expect(run.onChunk).not.toHaveBeenCalled()

    fs.appendFileSync(run.filePath, audio)
    await runNextFilePoll()

    expect(run.onChunk).toHaveBeenCalledTimes(1)
    expect(run.onChunk).toHaveBeenCalledWith(audio)

    await speech.cancel()
  })

  it('emits nothing while say has not written any audio yet', async () => {
    const run = await startSynthesizing({ speech })

    await runNextFilePoll()
    fs.writeFileSync(run.filePath, createSayWavHeader())
    await runNextFilePoll()

    expect(run.onChunk).not.toHaveBeenCalled()

    await speech.cancel()
  })

  it('polls quickly until a full audio frame has been read, then at the slower interval', async () => {
    const { audioFrameBytes } = constant().tts
    const { filePollIntervalMs, firstAudioFilePollIntervalMs } = constant().macOsSpeech
    const run = await startSynthesizing({ speech })
    fs.writeFileSync(run.filePath, createSayWavHeader())
    await vi.advanceTimersByTimeAsync(firstAudioFilePollIntervalMs)

    fs.appendFileSync(run.filePath, Buffer.alloc(audioFrameBytes - 1, 1))
    await vi.advanceTimersByTimeAsync(firstAudioFilePollIntervalMs)

    expect(run.onChunk).toHaveBeenCalledTimes(1)

    fs.appendFileSync(run.filePath, Buffer.alloc(1, 2))
    await vi.advanceTimersByTimeAsync(firstAudioFilePollIntervalMs)

    expect(run.onChunk).toHaveBeenCalledTimes(2)

    fs.appendFileSync(run.filePath, Buffer.alloc(64, 3))
    await vi.advanceTimersByTimeAsync(filePollIntervalMs - 1)

    expect(run.onChunk).toHaveBeenCalledTimes(2)

    await vi.advanceTimersByTimeAsync(1)

    expect(run.onChunk).toHaveBeenCalledTimes(3)

    await speech.cancel()
  })

  it('delivers the audio say wrote after the last poll before it resolves', async () => {
    const run = await startSynthesizing({ speech })
    const lastAudio = Buffer.alloc(5000, 4)
    fs.writeFileSync(run.filePath, createSayWavHeader())
    await runNextFilePoll()
    fs.appendFileSync(run.filePath, lastAudio)

    expect(run.onChunk).not.toHaveBeenCalled()

    exitProcess(run.fakeProcess, 0)
    await expect(run.speaking).resolves.toBeUndefined()

    expect(run.onChunk).toHaveBeenCalledTimes(1)
    expect(run.onChunk).toHaveBeenCalledWith(lastAudio)
    expect(fs.existsSync(run.filePath)).toBe(false)
  })

  it('resolves once say exits successfully', async () => {
    const run = await startSynthesizing({ speech })

    exitProcess(run.fakeProcess, 0)
    await expect(run.speaking).resolves.toBeUndefined()
    expect(fs.existsSync(run.filePath)).toBe(false)
    expect(run.fakeProcess.kill).not.toHaveBeenCalled()
  })

  it('rejects with the process stderr when say fails', async () => {
    const run = await startSynthesizing({ speech })

    run.fakeProcess.stderr.emit('data', Buffer.from(' could not open the audio device '))
    exitProcess(run.fakeProcess, 1)

    await expect(run.speaking).rejects.toThrow('macOS could not speak the text. could not open the audio device')
    expect(fs.existsSync(run.filePath)).toBe(false)
  })

  it('rejects with the spawn error when say cannot be started', async () => {
    const run = await startSynthesizing({ speech })

    run.fakeProcess.emit('error', new Error('spawn ENOENT'))
    exitProcess(run.fakeProcess, -2)

    await expect(run.speaking).rejects.toThrow('macOS could not speak the text. spawn ENOENT')
  })

  it('rejects when the file holds something other than WAV audio', async () => {
    const run = await startSynthesizing({ speech })
    fs.writeFileSync(run.filePath, Buffer.alloc(4096, 65))

    await runNextFilePoll()
    expect(run.fakeProcess.kill).toHaveBeenCalledTimes(1)

    killProcess(run.fakeProcess)

    await expect(run.speaking).rejects.toThrow('macOS could not speak the text. The audio written by say is not a WAV')
  })

  it('rejects when the audio is not the requested mono 16-bit PCM', async () => {
    const run = await startSynthesizing({ speech })
    fs.writeFileSync(run.filePath, createMinimalWavHeader({ channels: 2 }))

    await runNextFilePoll()
    killProcess(run.fakeProcess)

    await expect(run.speaking).rejects.toThrow('say wrote 2 channel 16-bit audio at 22050 Hz')
  })

  it('rejects when the header never turns into a recognizable WAV header', async () => {
    const run = await startSynthesizing({ speech })
    const junk = Buffer.alloc(constant().macOsSpeech.maxHeaderBytes + 1, 66)
    junk.write('RIFF', 0, 'latin1')
    junk.write('WAVE', 8, 'latin1')
    fs.writeFileSync(run.filePath, junk)

    await runNextFilePoll()
    killProcess(run.fakeProcess)

    await expect(run.speaking).rejects.toThrow('The audio written by say has no recognizable WAV header.')
  })

  it('stops the running say process on cancel and settles quietly', async () => {
    const run = await startSynthesizing({ speech })
    fs.writeFileSync(run.filePath, createSayWavHeader())

    await speech.cancel()

    expect(run.fakeProcess.kill).toHaveBeenCalledTimes(1)
    expect(fs.existsSync(run.filePath)).toBe(false)

    killProcess(run.fakeProcess)
    await expect(run.speaking).resolves.toBeUndefined()
    expect(run.onChunk).not.toHaveBeenCalled()
  })

  it('stops polling the file once the utterance was cancelled', async () => {
    const run = await startSynthesizing({ speech })

    await speech.cancel()
    fs.writeFileSync(run.filePath, Buffer.concat([createSayWavHeader(), Buffer.alloc(8, 1)]))
    await runNextFilePoll()

    expect(run.onChunk).not.toHaveBeenCalled()
    fs.rmSync(run.filePath, { force: true })
    killProcess(run.fakeProcess)
    await run.speaking
  })

  it('cancels the previous utterance before starting a new one', async () => {
    const first = await startSynthesizing({ speech })
    const second = await startSynthesizing({ speech })

    expect(first.fakeProcess.kill).toHaveBeenCalledTimes(1)
    expect(vi.mocked(second.fakeProcess.kill)).not.toHaveBeenCalled()
    expect(second.filePath).not.toBe(first.filePath)

    killProcess(first.fakeProcess)
    exitProcess(second.fakeProcess, 0)
    await Promise.all([first.speaking, second.speaking])

    expect(vi.mocked(second.fakeProcess.kill)).not.toHaveBeenCalled()
  })
})

describe('MacOsSpeech.prepareVoice', () => {
  let speech: MacOsSpeechInstance

  const preparedProcesses = (): FakeProcess[] => {
    return childProcessMock.spawn.mock.results.map((result) => {
      return result.value as FakeProcess
    })
  }

  beforeEach(async () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] })
    osUtilMock.resolvePlatform.mockReturnValue('MACOS')
    mockCommandOutputs({ [DEFAULTS_COMMAND]: SPOKEN_CONTENT_PLIST, [SAY_COMMAND]: VOICE_LIST_OUTPUT })
    speech = new MacOsSpeech()
    await speech.loadVoices()
    childProcessMock.execFile.mockClear()
    childProcessMock.spawn.mockImplementation(() => {
      return createFakeProcess()
    })
  })

  afterEach(() => {
    vi.useRealTimers()
  })

  it('starts say before the text is known and hands that process to the utterance', async () => {
    speech.prepareVoice({ rateWpm: 203, voice: SYSTEM_VOICE })
    const prepared = preparedProcesses()[0] as FakeProcess
    expect(vi.mocked(prepared.stdin.end)).not.toHaveBeenCalled()

    const run = await startSynthesizing({ speech })

    expect(childProcessMock.spawn).toHaveBeenCalledTimes(1)
    expect(spawnArgs(0)).toEqual(['-v', SYSTEM_VOICE, '-r', '203', '-o', run.filePath, '--data-format=LEI16@22050'])
    expect(vi.mocked(prepared.stdin.end)).toHaveBeenCalledWith('Hello there.')

    exitProcess(prepared, 0)
    await run.speaking
  })

  it('keeps one prepared process for the same voice and rate', () => {
    speech.prepareVoice({ rateWpm: 203, voice: SYSTEM_VOICE })
    speech.prepareVoice({ rateWpm: 203, voice: SYSTEM_VOICE })

    expect(childProcessMock.spawn).toHaveBeenCalledTimes(1)
    expect(preparedProcesses()[0]?.kill).not.toHaveBeenCalled()
  })

  it('replaces a prepared process that was started for another voice or rate', () => {
    speech.prepareVoice({ rateWpm: 203, voice: SYSTEM_VOICE })
    speech.prepareVoice({ rateWpm: 203, voice: 'Karen' })

    expect(preparedProcesses()[0]?.kill).toHaveBeenCalledTimes(1)
    expect(childProcessMock.spawn).toHaveBeenCalledTimes(2)
    expect(spawnArgs(1)[1]).toBe('Karen')

    speech.prepareVoice({ rateWpm: 180, voice: 'Karen' })

    expect(childProcessMock.spawn).toHaveBeenCalledTimes(3)
    expect(preparedProcesses()[1]?.kill).toHaveBeenCalledTimes(1)
  })

  it('starts a fresh process for an utterance that does not match the prepared one', async () => {
    speech.prepareVoice({ rateWpm: 203, voice: SYSTEM_VOICE })
    const run = await startSynthesizing({ speech, voice: 'Karen' })

    expect(childProcessMock.spawn).toHaveBeenCalledTimes(2)
    expect(preparedProcesses()[0]?.kill).toHaveBeenCalledTimes(1)
    expect(spawnArgs(1)[1]).toBe('Karen')

    exitProcess(run.fakeProcess, 0)
    await run.speaking
  })

  it('does not prepare a voice that is not in the list', () => {
    speech.prepareVoice({ rateWpm: 203, voice: 'Not Installed' })

    expect(childProcessMock.spawn).not.toHaveBeenCalled()
  })

  it('discards a prepared process that is not used within its lifetime', async () => {
    speech.prepareVoice({ rateWpm: 203, voice: SYSTEM_VOICE })
    const prepared = preparedProcesses()[0] as FakeProcess

    await vi.advanceTimersByTimeAsync(constant().macOsSpeech.preparedVoiceTtlMs)

    expect(prepared.kill).toHaveBeenCalledTimes(1)
    expect(childProcessMock.spawn).toHaveBeenCalledTimes(1)
  })

  it('replaces a prepared process that already exited', async () => {
    speech.prepareVoice({ rateWpm: 203, voice: SYSTEM_VOICE })
    const prepared = preparedProcesses()[0] as FakeProcess
    prepared.exitCode = 1

    const run = await startSynthesizing({ speech })

    expect(childProcessMock.spawn).toHaveBeenCalledTimes(2)
    expect(vi.mocked(prepared.stdin.end)).not.toHaveBeenCalled()
    expect(prepared.kill).not.toHaveBeenCalled()
    expect(vi.mocked(run.fakeProcess.stdin.end)).toHaveBeenCalledWith('Hello there.')

    exitProcess(run.fakeProcess, 0)
    await run.speaking
  })

  it('survives a prepared process that fails to spawn and starts a fresh one for the utterance', async () => {
    speech.prepareVoice({ rateWpm: 203, voice: SYSTEM_VOICE })
    const prepared = preparedProcesses()[0] as FakeProcess

    prepared.emit('error', new Error('spawn ENOENT'))
    exitProcess(prepared, -2)

    const run = await startSynthesizing({ speech })

    expect(childProcessMock.spawn).toHaveBeenCalledTimes(2)
    expect(vi.mocked(prepared.stdin.end)).not.toHaveBeenCalled()
    expect(vi.mocked(run.fakeProcess.stdin.end)).toHaveBeenCalledWith('Hello there.')

    exitProcess(run.fakeProcess, 0)
    await run.speaking
  })

  it('stops the prepared process on cancel', async () => {
    speech.prepareVoice({ rateWpm: 203, voice: SYSTEM_VOICE })
    const prepared = preparedProcesses()[0] as FakeProcess

    await speech.cancel()

    expect(prepared.kill).toHaveBeenCalledTimes(1)
    expect(speech.hasVoice({ name: SYSTEM_VOICE })).toBe(true)
  })
})
