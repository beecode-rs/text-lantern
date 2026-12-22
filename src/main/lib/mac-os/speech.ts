import { singletonPattern } from '@beecode/msh-util/singleton/pattern'
import { type ChildProcess, execFile, spawn } from 'node:child_process'
import fs from 'node:fs'

import { OS } from '#src/main/business/enum/os-enum'
import { constant } from '#src/main/util/constants'
import { logger } from '#src/main/util/logger'
import { osUtil } from '#src/main/util/os-util'
import { pathUtil } from '#src/main/util/path-util'

export type MacOsVoice = {
  isSystemVoice: boolean
  lang: string
  locale: string
  name: string
}

type MacOsSystemVoice = {
  name: string
  rateWpm: number | undefined
}

type MacOsUtterance = {
  childProcess: ChildProcess
  failure: Error | undefined
  fileDescriptor: number | undefined
  filePath: string
  headerBytes: Buffer
  isDiscarded: boolean
  payloadOffset: number | undefined
  pollTimer: ReturnType<typeof setTimeout> | undefined
  rateWpm: number
  readBuffer: Buffer
  readPosition: number
  stderr: string
  voice: string
}

type MacOsUtteranceRequest = { rateWpm: number; voice: string }

type MacOsChunkHandler = { onChunk: (chunk: Buffer) => void }

export class MacOsSpeech {
  protected _active: MacOsUtterance | undefined = undefined

  protected _fileCounter = 0

  protected _generation = 0

  protected _loadedAtMs = 0

  protected _loadPromise: Promise<void> | undefined = undefined

  protected _prepared: MacOsUtterance | undefined = undefined

  protected _preparedExpiry: ReturnType<typeof setTimeout> | undefined = undefined

  protected _systemVoice: MacOsSystemVoice | undefined = undefined

  protected _voices: MacOsVoice[] = []

  isSupported(): boolean {
    return osUtil.resolvePlatform() === OS.MACOS
  }

  async loadVoices(): Promise<void> {
    if (!this.isSupported() || this._isVoiceListFresh()) {
      return
    }

    await this._discoverVoicesLoggingFailure()
  }

  async hasVoiceWithRefresh(params: { name: string }): Promise<boolean> {
    const { name } = params
    if (!this.isSupported()) {
      return false
    }
    if (this.hasVoice({ name })) {
      return true
    }
    await this._discoverVoicesLoggingFailure()

    return this.hasVoice({ name })
  }

  voices(): MacOsVoice[] {
    return this._voices
  }

  hasVoice(params: { name: string }): boolean {
    const { name } = params

    return this._voices.some((voice) => {
      return voice.name === name
    })
  }

  defaultSpeechRateWpm(params: { voice: string }): number {
    const { voice } = params
    const systemVoice = this._systemVoice
    if (
      systemVoice?.rateWpm !== undefined &&
      this._isSystemVoiceName({ listedName: voice, selectedName: systemVoice.name })
    ) {
      return systemVoice.rateWpm
    }

    return constant().macOsSpeech.defaultRateWpm
  }

  async ensureVoiceInstalled(params: { voice: string }): Promise<void> {
    const { voice } = params
    if (!this.isSupported()) {
      throw new Error('macOS voices are only available on macOS.')
    }
    if (!(await this.hasVoiceWithRefresh({ name: voice }))) {
      throw new Error(
        `Voice "${voice}" is not installed on this Mac. Add it in System Settings → Accessibility → Spoken Content, then try again.`,
      )
    }
  }

  prepareVoice(params: MacOsUtteranceRequest): void {
    const prepared = this._prepared
    if (!this.isSupported() || !this.hasVoice({ name: params.voice })) {
      return
    }
    if (prepared && this._isSameUtteranceRequest({ request: params, utterance: prepared })) {
      return
    }
    this._discardPrepared()
    this._prepared = this._spawnUtterance(params)
    this._preparedExpiry = setTimeout(() => {
      this._discardPrepared()
    }, constant().macOsSpeech.preparedVoiceTtlMs)
  }

  async synthesize(params: MacOsChunkHandler & MacOsUtteranceRequest & { text: string }): Promise<void> {
    const { onChunk, text } = params
    if (!this.isSupported()) {
      throw new Error('macOS voices are only available on macOS.')
    }
    this._discardActive()
    const utterance = this._adoptUtterance({ rateWpm: params.rateWpm, voice: params.voice })
    this._active = utterance
    try {
      await this._speakText({ onChunk, text, utterance })
    } finally {
      this._discardUtterance({ utterance })
      if (this._active === utterance) {
        this._active = undefined
      }
    }
  }

  cancel(): Promise<void> {
    this._generation += 1
    this._discardPrepared()
    this._discardActive()

    return Promise.resolve()
  }

  protected _discardActive(): void {
    const active = this._active
    this._active = undefined
    if (active) {
      this._discardUtterance({ utterance: active })
    }
  }

  protected _discardPrepared(): void {
    clearTimeout(this._preparedExpiry)
    this._preparedExpiry = undefined
    const prepared = this._prepared
    this._prepared = undefined
    if (prepared) {
      this._discardUtterance({ utterance: prepared })
    }
  }

  protected _discardUtterance(params: { utterance: MacOsUtterance }): void {
    const { utterance } = params
    utterance.isDiscarded = true
    clearTimeout(utterance.pollTimer)
    utterance.pollTimer = undefined
    if (this._isUtteranceRunning(utterance)) {
      this._killUtteranceProcess(utterance)
      utterance.childProcess.once('close', () => {
        this._removeUtteranceFile({ utterance })
      })
    }
    if (utterance.fileDescriptor !== undefined) {
      try {
        fs.closeSync(utterance.fileDescriptor)
      } catch {
        this._noop()
      }
      utterance.fileDescriptor = undefined
    }
    this._removeUtteranceFile({ utterance })
  }

  protected _killUtteranceProcess(utterance: MacOsUtterance): void {
    try {
      utterance.childProcess.kill()
    } catch {
      this._noop()
    }
  }

  protected _removeUtteranceFile(params: { utterance: MacOsUtterance }): void {
    try {
      fs.rmSync(params.utterance.filePath, { force: true })
    } catch {
      this._noop()
    }
  }

  protected _adoptUtterance(request: MacOsUtteranceRequest): MacOsUtterance {
    const prepared = this._prepared
    this._prepared = undefined
    clearTimeout(this._preparedExpiry)
    this._preparedExpiry = undefined
    if (prepared && this._isSameUtteranceRequest({ request, utterance: prepared })) {
      if (this._isUtteranceRunning(prepared)) {
        return prepared
      }
    }
    if (prepared) {
      this._discardUtterance({ utterance: prepared })
    }

    return this._spawnUtterance(request)
  }

  protected _isSameUtteranceRequest(params: { request: MacOsUtteranceRequest; utterance: MacOsUtterance }): boolean {
    const { request, utterance } = params

    return utterance.voice === request.voice && utterance.rateWpm === request.rateWpm
  }

  protected _isUtteranceRunning(utterance: MacOsUtterance): boolean {
    return utterance.childProcess.exitCode === null && utterance.childProcess.signalCode === null
  }

  protected _spawnUtterance(request: MacOsUtteranceRequest): MacOsUtterance {
    const { rateWpm, voice } = request
    const speech = constant().macOsSpeech
    this._fileCounter += 1
    const filePath = pathUtil.tempFile(`text-lantern-speech-${String(process.pid)}-${String(this._fileCounter)}.wav`)
    const childProcess = spawn(
      speech.sayCommandPath,
      ['-v', voice, '-r', String(rateWpm), '-o', filePath, `--data-format=${speech.outputDataFormat}`],
      { stdio: ['pipe', 'ignore', 'pipe'] },
    )
    const utterance: MacOsUtterance = {
      childProcess,
      failure: undefined,
      fileDescriptor: undefined,
      filePath,
      headerBytes: Buffer.alloc(0),
      isDiscarded: false,
      payloadOffset: undefined,
      pollTimer: undefined,
      rateWpm,
      readBuffer: Buffer.alloc(speech.readChunkBytes),
      readPosition: 0,
      stderr: '',
      voice,
    }
    childProcess.stderr.on('data', (chunk: Buffer) => {
      utterance.stderr = `${utterance.stderr}${chunk.toString()}`.slice(-speech.stderrTailChars)
    })
    childProcess.on('error', (error: Error) => {
      utterance.failure = error
    })
    childProcess.stdin.on('error', () => {
      return undefined
    })

    return utterance
  }

  protected async _speakText(params: MacOsChunkHandler & { text: string; utterance: MacOsUtterance }): Promise<void> {
    const { onChunk, text, utterance } = params
    const generation = this._generation
    const hasExited = this._waitForExit({ generation, onChunk, utterance })
    this._scheduleFilePoll({ onChunk, utterance })
    utterance.childProcess.stdin?.end(this._neutralizeEmbeddedCommands(text))
    await hasExited
  }

  protected _waitForExit(params: MacOsChunkHandler & { generation: number; utterance: MacOsUtterance }): Promise<void> {
    const { generation, onChunk, utterance } = params

    return new Promise<void>((resolve, reject) => {
      utterance.childProcess.once('close', (code) => {
        this._settleAfterExit({ code, generation, onChunk, reject, resolve, utterance })
      })
    })
  }

  protected _settleAfterExit(params: {
    code: number | null
    generation: number
    onChunk: (chunk: Buffer) => void
    reject: (error: Error) => void
    resolve: () => void
    utterance: MacOsUtterance
  }): void {
    const { code, generation, onChunk, reject, resolve, utterance } = params
    if (utterance.isDiscarded || this._generation !== generation) {
      resolve()

      return
    }
    try {
      this._readNewBytes({ onChunk, utterance })
    } catch (error) {
      utterance.failure = this._toError(error)
    }
    const failure = this._resolveExitFailure({ code, utterance })
    if (failure) {
      reject(failure)

      return
    }
    resolve()
  }

  protected _resolveExitFailure(params: { code: number | null; utterance: MacOsUtterance }): Error | undefined {
    const { code, utterance } = params
    if (utterance.failure) {
      return new Error(this._speechErrorMessage({ error: utterance.failure, stderr: utterance.stderr }))
    }
    if (code !== 0) {
      return new Error(
        this._speechErrorMessage({
          error: new Error(`say exited with code ${String(code)}.`),
          stderr: utterance.stderr,
        }),
      )
    }

    return undefined
  }

  protected _scheduleFilePoll(params: MacOsChunkHandler & { utterance: MacOsUtterance }): void {
    const { utterance } = params
    utterance.pollTimer = setTimeout(() => {
      this._pollFile(params)
    }, this._resolveFilePollIntervalMs({ utterance }))
  }

  protected _resolveFilePollIntervalMs(params: { utterance: MacOsUtterance }): number {
    const { utterance } = params
    const { payloadOffset, readPosition } = utterance
    const { filePollIntervalMs, firstAudioFilePollIntervalMs } = constant().macOsSpeech
    if (payloadOffset === undefined || readPosition - payloadOffset < constant().tts.audioFrameBytes) {
      return firstAudioFilePollIntervalMs
    }

    return filePollIntervalMs
  }

  protected _pollFile(params: MacOsChunkHandler & { utterance: MacOsUtterance }): void {
    const { utterance } = params
    if (this._active !== utterance) {
      return
    }
    try {
      this._readNewBytes(params)
    } catch (error) {
      utterance.failure = this._toError(error)
      this._killUtteranceProcess(utterance)

      return
    }
    this._scheduleFilePoll(params)
  }

  protected _readNewBytes(params: MacOsChunkHandler & { utterance: MacOsUtterance }): void {
    const { utterance } = params
    utterance.fileDescriptor ??= this._openUtteranceFile({ utterance })
    if (utterance.fileDescriptor === undefined) {
      return
    }
    const byteCount = fs.readSync(
      utterance.fileDescriptor,
      utterance.readBuffer,
      0,
      utterance.readBuffer.length,
      utterance.readPosition,
    )
    if (byteCount === 0) {
      return
    }
    this._consumeBytes({ bytes: utterance.readBuffer.subarray(0, byteCount), onChunk: params.onChunk, utterance })
    utterance.readPosition += byteCount
    this._readNewBytes(params)
  }

  protected _openUtteranceFile(params: { utterance: MacOsUtterance }): number | undefined {
    try {
      return fs.openSync(params.utterance.filePath, 'r')
    } catch {
      return undefined
    }
  }

  protected _consumeBytes(params: MacOsChunkHandler & { bytes: Buffer; utterance: MacOsUtterance }): void {
    const { bytes, utterance } = params
    if (utterance.payloadOffset !== undefined) {
      params.onChunk(Buffer.from(bytes))

      return
    }
    utterance.headerBytes = Buffer.concat([utterance.headerBytes, bytes])
    const payloadOffset = this._resolvePcmPayloadOffset({ bytes: utterance.headerBytes })
    if (payloadOffset === undefined) {
      this._requireHeaderWithinLimit({ byteCount: utterance.headerBytes.length })

      return
    }
    utterance.payloadOffset = payloadOffset
    const payloadBytes = utterance.headerBytes.subarray(payloadOffset)
    if (payloadBytes.length > 0) {
      params.onChunk(Buffer.from(payloadBytes))
    }
  }

  protected _requireHeaderWithinLimit(params: { byteCount: number }): void {
    if (params.byteCount > constant().macOsSpeech.maxHeaderBytes) {
      throw new Error('The audio written by say has no recognizable WAV header.')
    }
  }

  protected _resolvePcmPayloadOffset(params: { bytes: Buffer }): number | undefined {
    const { bytes } = params
    if (bytes.length < 12) {
      return undefined
    }
    if (bytes.toString('latin1', 0, 4) !== 'RIFF' || bytes.toString('latin1', 8, 12) !== 'WAVE') {
      throw new Error('The audio written by say is not a WAV file.')
    }

    return this._walkWavChunks({ bytes, offset: 12 })
  }

  protected _walkWavChunks(params: { bytes: Buffer; offset: number }): number | undefined {
    const { bytes, offset } = params
    if (offset + 8 > bytes.length) {
      return undefined
    }
    const chunkId = bytes.toString('latin1', offset, offset + 4)
    const chunkSize = bytes.readUInt32LE(offset + 4)
    if (chunkId === 'data') {
      return offset + 8
    }
    if (chunkId === 'fmt ') {
      this._requirePcmFormat({ bytes, offset })
    }

    return this._walkWavChunks({ bytes, offset: offset + 8 + chunkSize + (chunkSize % 2) })
  }

  protected _requirePcmFormat(params: { bytes: Buffer; offset: number }): void {
    const { bytes, offset } = params
    const formatOffset = offset + 8
    if (formatOffset + 16 > bytes.length) {
      return
    }
    const expected = constant().macOsSpeech
    const audioFormat = bytes.readUInt16LE(formatOffset)
    const channels = bytes.readUInt16LE(formatOffset + 2)
    const sampleRateHz = bytes.readUInt32LE(formatOffset + 4)
    const bitsPerSample = bytes.readUInt16LE(formatOffset + 14)
    if (audioFormat !== 1 || channels !== 1 || bitsPerSample !== 16 || sampleRateHz !== expected.outputSampleRateHz) {
      throw new Error(
        `say wrote ${String(channels)} channel ${String(bitsPerSample)}-bit audio at ${String(sampleRateHz)} Hz instead of the requested mono 16-bit ${String(expected.outputSampleRateHz)} Hz.`,
      )
    }
  }

  protected _toError(error: unknown): Error {
    if (error instanceof Error) {
      return error
    }

    return new Error(String(error))
  }

  protected _noop(): void {
    return undefined
  }

  protected _discoverVoicesLoggingFailure(): Promise<void> {
    this._loadPromise ??= this._discoverVoices()
      .catch((error: unknown) => {
        logger().warn('macOS voice discovery failed:', error)
      })
      .finally(() => {
        this._loadPromise = undefined
      })

    return this._loadPromise
  }

  protected async _discoverVoices(): Promise<void> {
    const [voiceListOutput, preferencesXml] = await Promise.all([
      this._runCommand({
        args: constant().macOsSpeech.listVoicesArgs,
        commandPath: constant().macOsSpeech.sayCommandPath,
      }),
      this._readPreferencesXmlOrEmpty(),
    ])
    this._systemVoice = this._parseSystemVoice({ xml: preferencesXml })
    this._voices = this._parseVoiceList({ output: voiceListOutput, systemVoiceName: this._systemVoice?.name })
    this._loadedAtMs = Date.now()
  }

  protected _readPreferencesXmlOrEmpty(): Promise<string> {
    return this._runCommand({
      args: constant().macOsSpeech.preferencesArgs,
      commandPath: constant().macOsSpeech.defaultsCommandPath,
    }).catch(() => {
      return ''
    })
  }

  protected _runCommand(params: { args: string[]; commandPath: string }): Promise<string> {
    const { args, commandPath } = params

    return new Promise<string>((resolve, reject) => {
      execFile(commandPath, args, (error, stdout) => {
        if (error) {
          reject(new Error(error.message))

          return
        }

        resolve(stdout)
      })
    })
  }

  protected _isVoiceListFresh(): boolean {
    if (this._loadedAtMs === 0) {
      return false
    }

    return Date.now() - this._loadedAtMs < constant().macOsSpeech.voiceListTtlMs
  }

  protected _parseVoiceList(params: { output: string; systemVoiceName: string | undefined }): MacOsVoice[] {
    const listedVoices = params.output.split('\n').flatMap((line): MacOsVoice[] => {
      const match = constant().macOsSpeech.voiceListLineRegex.exec(line)
      if (!match) {
        return []
      }
      const locale = match[2]
      const language = locale.split('_')[0].toLowerCase()

      return [
        {
          isSystemVoice: false,
          lang: constant().macOsSpeech.languageCodeAliases[language] ?? language,
          locale,
          name: match[1].trim(),
        },
      ]
    })
    const uniqueVoices = [...new Map(listedVoices.map((voice) => [voice.name, voice] as const)).values()]

    return uniqueVoices
      .map((voice) => {
        return {
          ...voice,
          isSystemVoice: this._isSystemVoiceName({ listedName: voice.name, selectedName: params.systemVoiceName }),
        }
      })
      .sort((first, second) => {
        return this._compareVoices({ first, second })
      })
  }

  protected _isSystemVoiceName(params: { listedName: string; selectedName: string | undefined }): boolean {
    const { listedName, selectedName } = params
    if (!selectedName) {
      return false
    }

    return listedName === selectedName || listedName.startsWith(`${selectedName} (`)
  }

  protected _compareVoices(params: { first: MacOsVoice; second: MacOsVoice }): number {
    const { first, second } = params
    if (first.isSystemVoice !== second.isSystemVoice) {
      if (first.isSystemVoice) {
        return -1
      }

      return 1
    }
    if (first.lang !== second.lang) {
      return first.lang.localeCompare(second.lang)
    }

    return first.name.localeCompare(second.name)
  }

  protected _parseSystemVoice(params: { xml: string }): MacOsSystemVoice | undefined {
    const name = constant().macOsSpeech.selectedVoiceNameRegex.exec(params.xml)?.[1]
    if (!name) {
      return undefined
    }

    return { name, rateWpm: this._parseSystemVoiceRateWpm({ xml: params.xml }) }
  }

  protected _parseSystemVoiceRateWpm(params: { xml: string }): number | undefined {
    const creator = constant().macOsSpeech.selectedVoiceCreatorRegex.exec(params.xml)?.[1]
    const voiceId = constant().macOsSpeech.selectedVoiceIdRegex.exec(params.xml)?.[1]
    if (!creator || !voiceId) {
      return undefined
    }
    const rateEntries = params.xml.matchAll(constant().macOsSpeech.voiceRateEntryRegex)
    const matchedEntry = Array.from(rateEntries).find((entry) => {
      return entry[1] === creator && entry[2] === voiceId
    })
    if (!matchedEntry) {
      return undefined
    }

    return Number(matchedEntry[3])
  }

  protected _neutralizeEmbeddedCommands(text: string): string {
    const { embeddedCommandNeutralizedOpenTag, embeddedCommandOpenTag } = constant().macOsSpeech

    return text.replaceAll(embeddedCommandOpenTag, embeddedCommandNeutralizedOpenTag)
  }

  protected _speechErrorMessage(params: { error: Error; stderr: string }): string {
    const stderr = params.stderr.trim()
    if (stderr) {
      return `macOS could not speak the text. ${stderr.slice(0, constant().macOsSpeech.stderrExcerptChars)}`
    }

    return `macOS could not speak the text. ${params.error.message}`
  }
}

export const macOsSpeechSingleton = singletonPattern(() => new MacOsSpeech())
