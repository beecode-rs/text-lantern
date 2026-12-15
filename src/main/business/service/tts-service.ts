import { singletonPattern } from '@beecode/msh-util/singleton/pattern'
import { EventEmitter } from 'node:events'

import { TextService } from '#src/main/business/service/text-service'
import { historyDalSingleton } from '#src/main/dal/history-dal'
import { Selection, SelectionPermissionError } from '#src/main/lib/selection'
import { ttsProviderRegistrySingleton } from '#src/main/lib/tts/provider-registry'
import { type TtsProviderAdapter } from '#src/main/lib/tts/tts-provider'
import { constant } from '#src/main/util/constants'
import { langUtil } from '#src/main/util/lang-util'
import {
  type Lang,
  type LanguageBinding,
  type Settings,
  TtsProvider,
  TtsState,
  type TtsStatus,
} from '#src/shared/types'
import { voiceIdParser } from '#src/shared/voice/voice-id'

type TtsInput = { rawText: string; selectionError: TtsStatus | undefined }

type TtsStreamState = { isStarted: boolean; remainder: Buffer }

export class TtsService {
  readonly events: EventEmitter

  protected _active: object | null = null

  protected _activeProvider: TtsProviderAdapter | null = null

  protected _isPlayerReady = false

  protected _lastAutoLangCode = ''

  protected _lastStatus: TtsStatus = { state: TtsState.IDLE }

  protected _providerCancellation: Promise<void> = Promise.resolve()

  protected _runGeneration = 0

  constructor() {
    this.events = new EventEmitter()
    this.events.setMaxListeners(50)
  }

  async prewarmVoice(params: { voice: string }): Promise<void> {
    try {
      if (!params.voice) {
        return
      }
      const provider = this._providerForVoice({ voice: params.voice })
      if (!provider.hasDownloadableVoices || !provider.hasVoiceModelFiles({ voice: params.voice })) {
        return
      }
      await provider.ensureReadyForVoice({ voice: params.voice })
    } catch {
      return
    }
  }

  async speak(params: { lang: Lang; text?: string; shouldSkipHistory?: boolean; settings: Settings }): Promise<void> {
    const runGeneration = await this.stop()
    this._prepareVoice({ lang: params.lang, settings: params.settings })
    this._emitTtsStatus({ state: TtsState.LISTENING })

    const input = await this._grabInputText({ runGeneration, text: params.text })
    if (this._runGeneration !== runGeneration) {
      return
    }
    if (input.selectionError) {
      this._emitTtsStatus(input.selectionError)

      return
    }

    try {
      await this._startUtterance({
        isHistorySkipped: params.shouldSkipHistory,
        lang: params.lang,
        rawText: input.rawText,
        runGeneration,
        settings: params.settings,
      })
    } catch (error) {
      if (this._runGeneration !== runGeneration) {
        return
      }
      this._emitTtsStatus({ error: this._errorMessage(error), state: TtsState.ERROR })
    }
  }

  async previewVoice(params: { settings: Settings; voice: string }): Promise<void> {
    const runGeneration = await this.stop()

    try {
      if (this._runGeneration !== runGeneration) {
        return
      }
      const { name, provider: voiceProvider } = voiceIdParser.parse({ id: params.voice })
      if (voiceProvider !== TtsProvider.MACOS) {
        throw new Error(`Voice "${params.voice}" cannot be previewed here. Only macOS voices have a sample preview.`)
      }

      const provider = ttsProviderRegistrySingleton().providerFor({ provider: voiceProvider })
      const token: object = {}
      this._active = token
      this._activeProvider = provider
      this._emitTtsStatus({ state: TtsState.SYNTHESIZING, voice: params.voice })
      await this._streamUtterance({
        provider,
        runId: runGeneration,
        speed: params.settings.rate,
        text: this._voicePreviewText({ voiceName: name }),
        token,
        voice: params.voice,
      })
    } catch (error) {
      if (this._runGeneration !== runGeneration) {
        return
      }
      this._emitTtsStatus({ error: this._errorMessage(error), state: TtsState.ERROR })
    }
  }

  stop(): Promise<number> {
    const generation = ++this._runGeneration
    this._providerCancellation = this._cancelProvider({
      previousCancellation: this._providerCancellation,
      provider: this._activeProvider,
    })
    this._active = null
    this._activeProvider = null
    this.events.emit('stopPlayback')
    this._emitIdle()

    return Promise.resolve(generation)
  }

  markPlayerReady(): void {
    this._isPlayerReady = true
  }

  markPlayerGone(): void {
    this._isPlayerReady = false
  }

  playbackEnded(params: { runId: number }): void {
    if (params.runId !== this._runGeneration) {
      return
    }
    this._emitIdle()
  }

  isReading(): boolean {
    return this._active !== null
  }

  getStatus(): TtsStatus {
    return this._lastStatus
  }

  dispose(): void {
    ttsProviderRegistrySingleton().disposeAll()
  }

  protected _cancelProvider(params: {
    previousCancellation: Promise<void>
    provider: TtsProviderAdapter | null
  }): Promise<void> {
    const cancellation = this._startProviderCancellation(params.provider)

    return Promise.all([params.previousCancellation, cancellation]).then(() => {
      return undefined
    })
  }

  protected _startProviderCancellation(provider: TtsProviderAdapter | null): Promise<void> {
    if (!provider) {
      return Promise.resolve()
    }
    try {
      return provider.cancelActive().catch(() => {
        return undefined
      })
    } catch {
      return Promise.resolve()
    }
  }

  protected _prepareVoice(params: { lang: Lang; settings: Settings }): void {
    try {
      const binding = langUtil.predictVoice({
        hintLangCode: this._lastAutoLangCode,
        lang: params.lang,
        settings: params.settings,
      })
      if (!binding) {
        return
      }
      this._providerForVoice({ voice: binding.voice }).prepareVoice?.({
        speed: this._resolveSpeed({ binding, globalRate: params.settings.rate }),
        voice: binding.voice,
      })
    } catch {
      return
    }
  }

  protected async _grabInputText(params: { runGeneration: number; text?: string }): Promise<TtsInput> {
    try {
      const rawText = await this._resolveInputText({ text: params.text })

      return { rawText, selectionError: undefined }
    } catch (error) {
      if (this._runGeneration !== params.runGeneration) {
        return { rawText: '', selectionError: undefined }
      }

      return { rawText: '', selectionError: this._selectionErrorStatus(error) }
    }
  }

  protected async _startUtterance(params: {
    isHistorySkipped: boolean | undefined
    lang: Lang
    rawText: string
    runGeneration: number
    settings: Settings
  }): Promise<void> {
    const { rawText, settings } = params
    if (!this._hasText(rawText)) {
      this._emitIdle()

      return
    }

    const cleaned = this._cleanTextIfEnabled({ settings, text: rawText })
    if (!this._hasText(cleaned)) {
      this._emitIdle()

      return
    }

    const capped = this._capTextToMaxLength({ maxChars: settings.maxChars, text: cleaned })
    const binding = langUtil.resolveVoice({ lang: params.lang, settings, text: capped })
    this._rememberAutoLangCode({ binding, lang: params.lang })

    if (!binding) {
      this._emitTtsStatus({
        error: 'No language is set up yet. Open Settings → Languages.',
        state: TtsState.ERROR,
      })

      return
    }

    const voice = binding.voice
    const provider = this._providerForVoice({ voice })
    if (provider.hasDownloadableVoices && !provider.hasVoiceModelFiles({ voice })) {
      this._emitTtsStatus({
        error: `Voice "${voice}" is not downloaded. Open Settings → Models.`,
        state: TtsState.ERROR,
      })

      return
    }

    const token: object = {}
    this._active = token
    this._activeProvider = provider
    this._emitTtsStatus({ state: TtsState.SYNTHESIZING, voice })
    if (!params.isHistorySkipped) {
      historyDalSingleton().add({ text: rawText, voice })
    }
    await this._streamUtterance({
      provider,
      runId: params.runGeneration,
      speed: this._resolveSpeed({ binding, globalRate: settings.rate }),
      text: capped,
      token,
      voice,
    })
  }

  protected async _streamUtterance(params: {
    provider: TtsProviderAdapter
    runId: number
    speed: number
    text: string
    token: object
    voice: string
  }): Promise<void> {
    const { provider, token } = params
    await this._providerCancellation
    if (this._active !== token) {
      return
    }
    if (!this._isPlayerReady) {
      this._emitPlayerNotReady({ token })

      return
    }

    try {
      const ready = await provider.ensureReadyForVoice({ voice: params.voice })
      if (this._active !== token) {
        return
      }
      void this._streamFromServer({
        provider,
        runId: params.runId,
        sampleRate: ready.sampleRate,
        speed: params.speed,
        text: params.text,
        token,
        voice: params.voice,
      })
    } catch (error) {
      if (this._active === token) {
        this._active = null
        this._emitTtsStatus({ error: this._errorMessage(error), state: TtsState.ERROR })
      }
    }
  }

  protected _emitPlayerNotReady(params: { token: object }): void {
    if (this._active !== params.token) {
      return
    }
    this._active = null
    this._emitTtsStatus({
      error: 'The window that plays the audio is not ready yet. Try again in a moment.',
      state: TtsState.ERROR,
    })
  }

  protected _emitTtsStatus(status: TtsStatus): void {
    this._lastStatus = status
    this.events.emit('status', status)
  }

  protected _emitIdle(): void {
    this._emitTtsStatus({ state: TtsState.IDLE })
  }

  protected _hasText(text: string): boolean {
    return text.length > 0
  }

  protected async _resolveInputText(params: { text?: string }): Promise<string> {
    if (params.text) {
      return params.text
    }

    return new Selection().grab()
  }

  protected _providerForVoice(params: { voice: string }): TtsProviderAdapter {
    const { provider } = voiceIdParser.parse({ id: params.voice })

    return ttsProviderRegistrySingleton().providerFor({ provider })
  }

  protected _rememberAutoLangCode(params: { binding: LanguageBinding | null; lang: Lang }): void {
    const { binding, lang } = params
    if (lang === 'auto' && binding) {
      this._lastAutoLangCode = binding.langCode
    }
  }

  protected _selectionErrorMessage(error: unknown): string {
    if (error instanceof Error) {
      return error.message
    }

    return 'Could not read the selected text.'
  }

  protected _selectionErrorStatus(error: unknown): TtsStatus {
    if (error instanceof SelectionPermissionError && error.missingMacPermissions.length > 0) {
      return { error: error.message, missingMacPermissions: error.missingMacPermissions, state: TtsState.ERROR }
    }

    return { error: this._selectionErrorMessage(error), state: TtsState.ERROR }
  }

  protected _cleanTextIfEnabled(params: { text: string; settings: Settings }): string {
    if (params.settings.shouldCleanText) {
      return new TextService().cleanText({
        input: params.text,
        shouldStripBrackets: params.settings.shouldStripBrackets,
      })
    }

    return params.text.trim()
  }

  protected _capTextToMaxLength(params: { text: string; maxChars: number }): string {
    if (params.maxChars > 0 && params.text.length > params.maxChars) {
      return `${params.text.slice(0, params.maxChars)} …`
    }

    return params.text
  }

  protected _resolveSpeed(params: { binding: LanguageBinding; globalRate: number }): number {
    if (params.binding.shouldOverrideRate) {
      return params.binding.rateOverride
    }

    return params.globalRate
  }

  protected _errorMessage(error: unknown): string {
    if (error instanceof Error) {
      return error.message
    }

    return String(error)
  }

  protected _forwardFrames(params: { remainder: Buffer; chunk: Buffer }): Buffer {
    return this._emitFrames(Buffer.concat([params.remainder, params.chunk]))
  }

  protected _emitFrames(remainder: Buffer): Buffer {
    if (remainder.length < constant().tts.audioFrameBytes) {
      return remainder
    }
    const frame = remainder.subarray(0, constant().tts.audioFrameBytes)
    const rest = remainder.subarray(constant().tts.audioFrameBytes)
    this.events.emit('audioChunk', Buffer.from(frame))

    return this._emitFrames(rest)
  }

  protected _voicePreviewText(params: { voiceName: string }): string {
    const { voiceName } = params

    return constant().macOsSpeech.voicePreviewText.replace('{voice}', () => {
      return voiceName
    })
  }

  protected async _streamFromServer(params: {
    provider: TtsProviderAdapter
    runId: number
    sampleRate: number
    speed: number
    text: string
    token: object
    voice: string
  }): Promise<void> {
    const streamState: TtsStreamState = { isStarted: false, remainder: Buffer.alloc(0) }

    const onChunk = (chunk: Buffer): void => {
      if (this._active !== params.token) {
        return
      }
      if (!streamState.isStarted) {
        streamState.isStarted = true
        this._emitTtsStatus({ state: TtsState.READING, voice: params.voice })
        this.events.emit('audioStart', { runId: params.runId, sampleRate: params.sampleRate, voice: params.voice })
      }
      streamState.remainder = this._forwardFrames({ chunk, remainder: streamState.remainder })
    }

    try {
      await params.provider.synthesize({ onChunk, speed: params.speed, text: params.text, voice: params.voice })
      if (this._active !== params.token) {
        return
      }
      if (streamState.isStarted) {
        if (streamState.remainder.length > 0) {
          this.events.emit('audioChunk', Buffer.from(streamState.remainder))
        }
        this.events.emit('audioEnd')
      } else {
        this._emitTtsStatus({ error: `${params.provider.provider} produced no audio.`, state: TtsState.ERROR })
      }
    } catch (error) {
      if (this._active !== params.token) {
        return
      }
      this._emitTtsStatus({ error: this._errorMessage(error), state: TtsState.ERROR })
    } finally {
      if (this._active === params.token) {
        this._active = null
      }
    }
  }
}

export const ttsServiceSingleton = singletonPattern(() => new TtsService())
