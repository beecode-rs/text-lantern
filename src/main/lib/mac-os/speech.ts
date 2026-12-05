import { singletonPattern } from '@beecode/msh-util/singleton/pattern'
import { type ChildProcess, execFile } from 'node:child_process'

import { OS } from '#src/main/business/enum/os-enum'
import { constant } from '#src/main/util/constants'
import { logger } from '#src/main/util/logger'
import { osUtil } from '#src/main/util/os-util'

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

export class MacOsSpeech {
  protected _activeProcess: ChildProcess | undefined = undefined
  protected _generation = 0
  protected _loadedAtMs = 0
  protected _loadPromise: Promise<void> | undefined = undefined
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

  async speak(params: { onStarted: () => void; rateWpm: number; text: string; voice: string }): Promise<void> {
    const { onStarted, rateWpm, text, voice } = params
    if (!this.isSupported()) {
      throw new Error('macOS voices are only available on macOS.')
    }
    if (!(await this.hasVoiceWithRefresh({ name: voice }))) {
      throw new Error(
        `Voice "${voice}" is not installed on this Mac. Add it in System Settings → Accessibility → Spoken Content, then try again.`,
      )
    }
    await this.cancel()

    return this._speakWithSay({ onStarted, rateWpm, text, voice })
  }

  cancel(): Promise<void> {
    this._generation += 1
    this._activeProcess?.kill()
    this._activeProcess = undefined

    return Promise.resolve()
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

  protected _speakWithSay(params: {
    onStarted: () => void
    rateWpm: number
    text: string
    voice: string
  }): Promise<void> {
    const { onStarted, rateWpm, text, voice } = params
    const generation = this._generation

    return new Promise<void>((resolve, reject) => {
      const sayProcess = execFile(
        constant().macOsSpeech.sayCommandPath,
        ['-v', voice, '-r', String(rateWpm)],
        (error, _stdout, stderr) => {
          if (this._generation !== generation) {
            resolve()

            return
          }
          this._activeProcess = undefined
          if (error) {
            reject(new Error(this._speechErrorMessage({ error, stderr })))

            return
          }
          resolve()
        },
      )
      this._activeProcess = sayProcess
      sayProcess.once('spawn', () => {
        if (this._generation === generation) {
          onStarted()
        }
      })
      sayProcess.stdin?.on('error', () => {
        return undefined
      })
      sayProcess.stdin?.end(this._neutralizeEmbeddedCommands(text))
    })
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
