// Supplements: no speech.contract.yaml exists for this module on purpose.
// Covers: MacOsSpeech parsing of the `say -v ?` voice list and of the macOS Spoken Content preferences plist,
// matching of the system voice between the two (the preferences name is the root of the listed name), voice
// discovery (dedupe, system voice first, cache lifetime, retry after a failure, no-op off macOS) and the
// speak/cancel handling of the `say` process. This is a Vitest fallback because contract yaml cannot express it:
// the module transitively imports `electron` (`#src/main/util/constants` reads `app.isPackaged` during module
// evaluation), and contract mocks intercept unit calls, not module-load property reads on an npm package.
// `vi.mock` is hoisted above the imports by Vitest, keeping this test Node-runnable. Protected members are exposed
// through a test subclass; `child_process.execFile` is replaced, so no `say` process is ever spawned.
import { type ChildProcess } from 'node:child_process'
import { EventEmitter } from 'node:events'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import type { MacOsVoice } from '#src/main/lib/mac-os/speech'

const childProcessMock = vi.hoisted(() => {
  return { execFile: vi.fn() }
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
  return { execFile: childProcessMock.execFile }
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

type SayCall = [commandPath: string, args: string[], callback: SayCallback]

type ParsedSystemVoice = { name: string; rateWpm: number | undefined }

type SpeakingRun = { fakeProcess: ChildProcess; onStarted: ReturnType<typeof vi.fn>; speaking: Promise<void> }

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

const createFakeProcess = (): ChildProcess => {
  const fakeProcess = new EventEmitter() as unknown as ChildProcess
  Object.assign(fakeProcess, { kill: vi.fn(), stdin: { end: vi.fn(), on: vi.fn() } })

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

const startSpeaking = async (params: {
  speech: MacOsSpeechInstance
  text?: string
  voice?: string
}): Promise<SpeakingRun> => {
  const fakeProcess = createFakeProcess()
  const onStarted = vi.fn()
  childProcessMock.execFile.mockImplementation(
    (commandPath: string, args: string[], callback: SayCallback): ChildProcess => {
      if (commandPath === SAY_COMMAND && args[1] === '?') {
        callback(null, VOICE_LIST_OUTPUT, '')

        return createFakeProcess()
      }
      if (commandPath === DEFAULTS_COMMAND) {
        callback(null, '', '')

        return createFakeProcess()
      }

      return fakeProcess
    },
  )
  const speaking = params.speech.speak({
    onStarted,
    rateWpm: 203,
    text: params.text ?? 'Hello there.',
    voice: params.voice ?? SYSTEM_VOICE,
  })
  await new Promise<void>((resolve) => {
    setImmediate(resolve)
  })

  return { fakeProcess, onStarted, speaking }
}

const sayCallAt = (index: number): SayCall => {
  return childProcessMock.execFile.mock.calls[index] as unknown as SayCall
}

const discoveryCommands = (): string[] => {
  return childProcessMock.execFile.mock.calls.map((call) => {
    return String(call?.[0])
  })
}

const finishSay = (index: number): void => {
  sayCallAt(index)[2](null, '', '')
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

describe('MacOsSpeech.speak', () => {
  let speech: MacOsSpeechInstance

  beforeEach(async () => {
    osUtilMock.resolvePlatform.mockReturnValue('MACOS')
    mockCommandOutputs({ [DEFAULTS_COMMAND]: SPOKEN_CONTENT_PLIST, [SAY_COMMAND]: VOICE_LIST_OUTPUT })
    speech = new MacOsSpeech()
    await speech.loadVoices()
    childProcessMock.execFile.mockClear()
  })

  it('refuses to speak off macOS', async () => {
    osUtilMock.resolvePlatform.mockReturnValue('LINUX')

    await expect(
      speech.speak({ onStarted: vi.fn(), rateWpm: 180, text: 'Hello', voice: SYSTEM_VOICE }),
    ).rejects.toThrow('macOS voices are only available on macOS.')
    expect(childProcessMock.execFile).not.toHaveBeenCalled()
  })

  it('refuses a voice that is not installed, after one fresh lookup', async () => {
    await expect(
      speech.speak({ onStarted: vi.fn(), rateWpm: 180, text: 'Hello', voice: 'Not Installed' }),
    ).rejects.toThrow('Voice "Not Installed" is not installed on this Mac.')
    expect(discoveryCommands()).toEqual([SAY_COMMAND, DEFAULTS_COMMAND])
  })

  it('speaks straight from the known voice list, even when the list is older than its lifetime', async () => {
    vi.useFakeTimers({ toFake: ['Date'] })
    try {
      vi.setSystemTime(Date.now() + constant().macOsSpeech.voiceListTtlMs + 1000)
      const run = await startSpeaking({ speech })

      expect(childProcessMock.execFile).toHaveBeenCalledTimes(1)
      expect(sayCallAt(0)[1]).toEqual(['-v', SYSTEM_VOICE, '-r', '203'])
      finishSay(0)
      await run.speaking
    } finally {
      vi.useRealTimers()
    }
  })

  it('rediscovers once for an unknown voice, so a voice installed meanwhile is picked up', async () => {
    mockCommandOutputs({ [DEFAULTS_COMMAND]: '', [SAY_COMMAND]: VOICE_LIST_LINE('Albert', 'en_US') })
    const staleSpeech = new MacOsSpeech()
    await staleSpeech.loadVoices()

    expect(staleSpeech.hasVoice({ name: 'Karen' })).toBe(false)

    childProcessMock.execFile.mockClear()
    const run = await startSpeaking({ speech: staleSpeech, voice: 'Karen' })

    expect(discoveryCommands()).toEqual([SAY_COMMAND, DEFAULTS_COMMAND, SAY_COMMAND])
    expect(sayCallAt(2)[1]).toEqual(['-v', 'Karen', '-r', '203'])
    finishSay(2)
    await run.speaking
  })

  it('runs say with the listed voice and rate as arguments and the neutralized text on stdin', async () => {
    const run = await startSpeaking({ speech, text: 'if [[ -d x ]]; then' })
    const [commandPath, args] = sayCallAt(0)

    expect(commandPath).toBe(SAY_COMMAND)
    expect(args).toEqual(['-v', SYSTEM_VOICE, '-r', '203'])
    expect(vi.mocked(run.fakeProcess.stdin!.end)).toHaveBeenCalledWith('if [ [ -d x ]]; then')

    run.fakeProcess.emit('spawn')

    expect(run.onStarted).toHaveBeenCalledTimes(1)
    finishSay(0)
  })

  it('resolves once say exits successfully', async () => {
    const run = await startSpeaking({ speech })

    finishSay(0)

    await expect(run.speaking).resolves.toBeUndefined()
  })

  it('rejects with the process stderr when say fails', async () => {
    const run = await startSpeaking({ speech })

    sayCallAt(0)[2](new Error('Command failed'), '', ' could not open the audio device ')

    await expect(run.speaking).rejects.toThrow('macOS could not speak the text. could not open the audio device')
  })

  it('stops the running say process on cancel and settles quietly', async () => {
    const run = await startSpeaking({ speech })
    run.fakeProcess.emit('spawn')

    await speech.cancel()

    expect(vi.mocked(run.fakeProcess.kill!)).toHaveBeenCalledTimes(1)

    finishSay(0)

    await expect(run.speaking).resolves.toBeUndefined()
  })

  it('does not report a start that arrives after the utterance was cancelled', async () => {
    const run = await startSpeaking({ speech })

    await speech.cancel()
    run.fakeProcess.emit('spawn')
    finishSay(0)
    await run.speaking

    expect(run.onStarted).not.toHaveBeenCalled()
  })

  it('cancels the previous utterance before starting a new one', async () => {
    const first = await startSpeaking({ speech })
    const second = await startSpeaking({ speech })

    expect(vi.mocked(first.fakeProcess.kill!)).toHaveBeenCalledTimes(1)

    finishSay(0)
    finishSay(1)
    await Promise.all([first.speaking, second.speaking])

    expect(vi.mocked(second.fakeProcess.kill!)).not.toHaveBeenCalled()
  })
})
