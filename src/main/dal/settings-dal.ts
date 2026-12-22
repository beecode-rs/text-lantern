import { singletonPattern } from '@beecode/msh-util/singleton/pattern'
import fs from 'node:fs'

import { constant } from '#src/main/util/constants'
import { logger } from '#src/main/util/logger'
import { pathUtil } from '#src/main/util/path-util'
import { loadingBleepDelayUtil } from '#src/shared/audio-feedback/loading-bleep-delay-util'
import { textPreprocessingUtil } from '#src/shared/text-preprocessing/text-preprocessing-util'
import { type LanguageBinding, type Settings, type TextPreprocessing, TtsProvider } from '#src/shared/types'
import { DEFAULT_ENGLISH_VOICE_NAME, DEFAULT_SERBIAN_VOICE_NAME } from '#src/shared/voice/default-voice'
import { voiceIdParser } from '#src/shared/voice/voice-id'
import { voiceIdleUnloadUtil } from '#src/shared/voice/voice-idle-unload-util'

interface LegacyShortcuts {
  auto?: string
  sr?: string
  en?: string
  stop?: string
}

interface LegacySettings {
  voiceSr?: string
  voiceEn?: string
  shortcuts?: LegacyShortcuts
  cleanText?: boolean
  shouldCleanText?: boolean
  stripBrackets?: boolean
  shouldStripBrackets?: boolean
  maxChars?: number
  startHidden?: boolean
}

type PersistedLanguageBinding = Omit<LanguageBinding, 'rateOverride' | 'shouldOverrideRate'> &
  Partial<Pick<LanguageBinding, 'rateOverride' | 'shouldOverrideRate'>>

export class SettingsDal {
  readonly defaults: Settings

  protected _cache: Settings = structuredClone(constant().settings.defaultSettings)

  protected readonly _listeners = new Set<() => void>()

  constructor() {
    this.defaults = constant().settings.defaultSettings
  }

  init(): Settings {
    try {
      const raw = fs.readFileSync(this._settingsFilePath(), 'utf8')
      const parsed = JSON.parse(raw) as Partial<Settings> & LegacySettings
      this._cache = this._buildSettings({ defaults: constant().settings.defaultSettings, parsed })
    } catch {
      this._cache = structuredClone(constant().settings.defaultSettings)
    }
    this._persistSettingsToDisk()

    return this._cache
  }

  get(): Settings {
    return this._cache
  }

  update(params: { patch: Partial<Settings> }): Settings {
    const patch = this._patchWithBindingRateDefaults({ patch: params.patch })
    this._cache = { ...this._cache, ...patch, ...this._mergedTextPreprocessing({ patch }) }
    this._persistSettingsToDisk()
    this._listeners.forEach((cb) => {
      cb()
    })

    return this._cache
  }

  onChange(cb: () => void): () => void {
    this._listeners.add(cb)

    return () => {
      this._listeners.delete(cb)
    }
  }

  protected _mergedTextPreprocessing(params: { patch: Partial<Settings> }): Partial<Settings> {
    const incoming = params.patch.textPreprocessing as Partial<TextPreprocessing> | undefined
    if (incoming === undefined) {
      return {}
    }
    const stored = this._cache.textPreprocessing
    const merged = {
      ...stored,
      ...incoming,
      isEnabledByStrategy: { ...stored.isEnabledByStrategy, ...incoming.isEnabledByStrategy },
    }

    return {
      textPreprocessing: textPreprocessingUtil.withDefaults({ defaults: this.defaults.textPreprocessing, raw: merged }),
    }
  }

  protected _migrateTextPreprocessing(params: {
    defaults: TextPreprocessing
    parsed: Partial<Settings> & LegacySettings
  }): TextPreprocessing {
    const { defaults, parsed } = params
    const textPreprocessing: unknown = parsed.textPreprocessing
    if (typeof textPreprocessing === 'object' && textPreprocessing !== null && !Array.isArray(textPreprocessing)) {
      return textPreprocessingUtil.withDefaults({ defaults, raw: textPreprocessing })
    }

    return textPreprocessingUtil.fromLegacy({
      defaults,
      legacy: {
        cleanText: parsed.shouldCleanText ?? parsed.cleanText,
        maxChars: parsed.maxChars,
        stripBrackets: parsed.shouldStripBrackets ?? parsed.stripBrackets,
      },
    })
  }

  protected _settingsFilePath(): string {
    return pathUtil.userDataFile('settings.json')
  }

  protected _migrateLegacyBindings(params: { parsed: LegacySettings }): PersistedLanguageBinding[] | null {
    const { parsed } = params
    const hasLegacy = parsed.voiceSr ?? parsed.voiceEn ?? parsed.shortcuts
    if (!hasLegacy) {
      return null
    }
    const sc = parsed.shortcuts ?? {}

    return [
      {
        id: 'sr',
        langCode: 'sr',
        shortcut: sc.sr ?? 'CommandOrControl+Shift+S',
        voice: parsed.voiceSr ?? DEFAULT_SERBIAN_VOICE_NAME,
      },
      {
        id: 'en',
        langCode: 'en',
        shortcut: sc.en ?? 'CommandOrControl+Shift+E',
        voice: parsed.voiceEn ?? DEFAULT_ENGLISH_VOICE_NAME,
      },
    ]
  }

  protected _migrateLegacyRate(params: {
    rate: number | undefined
    schemaVersion: number | undefined
  }): number | undefined {
    const { rate, schemaVersion } = params
    const rateSemanticsChangedAtSchemaVersion = 2
    if (rate === undefined) {
      return undefined
    }
    if ((schemaVersion ?? 1) >= rateSemanticsChangedAtSchemaVersion) {
      return rate
    }
    if (rate > 0) {
      return 1 / rate
    }

    return 1
  }

  protected _migrateVoiceIds(params: {
    bindings: LanguageBinding[]
    schemaVersion: number | undefined
  }): LanguageBinding[] {
    const { bindings, schemaVersion } = params
    const providerQualifiedVoiceIdSchemaVersion = 4
    if ((schemaVersion ?? 1) >= providerQualifiedVoiceIdSchemaVersion) {
      return bindings
    }

    return bindings.map((binding) => {
      if (typeof binding.voice !== 'string' || binding.voice === '' || binding.voice.includes('/')) {
        return binding
      }

      return {
        ...binding,
        voice: voiceIdParser.build({ name: binding.voice, provider: TtsProvider.PIPER }),
      }
    })
  }

  protected _resolveBindings(params: {
    defaults: LanguageBinding[]
    legacyBindings: PersistedLanguageBinding[] | null
    parsed: Partial<Settings> & LegacySettings
  }): LanguageBinding[] {
    if (Array.isArray(params.parsed.languageBindings)) {
      return this._withBindingRateDefaults({ bindings: params.parsed.languageBindings })
    }

    return this._withBindingRateDefaults({ bindings: params.legacyBindings ?? params.defaults })
  }

  protected _patchWithBindingRateDefaults(params: { patch: Partial<Settings> }): Partial<Settings> {
    if (!Array.isArray(params.patch.languageBindings)) {
      return params.patch
    }

    return {
      ...params.patch,
      languageBindings: this._withBindingRateDefaults({ bindings: params.patch.languageBindings }),
    }
  }

  protected _withBindingRateDefaults(params: { bindings: PersistedLanguageBinding[] }): LanguageBinding[] {
    return params.bindings.map((binding) => {
      return {
        ...binding,
        rateOverride: binding.rateOverride ?? constant().settings.defaultSettings.rate,
        shouldOverrideRate: binding.shouldOverrideRate ?? false,
      }
    })
  }

  protected _buildSettings(params: { defaults: Settings; parsed: Partial<Settings> & LegacySettings }): Settings {
    const { defaults, parsed } = params
    const legacyBindings = this._migrateLegacyBindings({ parsed })
    const resolvedBindings = this._resolveBindings({ defaults: defaults.languageBindings, legacyBindings, parsed })
    const bindings = this._migrateVoiceIds({ bindings: resolvedBindings, schemaVersion: parsed.schemaVersion })
    const autoShortcut = parsed.autoShortcut ?? parsed.shortcuts?.auto ?? defaults.autoShortcut
    const stopShortcut = parsed.stopShortcut ?? parsed.shortcuts?.stop ?? defaults.stopShortcut
    const rate = this._migrateLegacyRate({ rate: parsed.rate, schemaVersion: parsed.schemaVersion }) ?? defaults.rate
    const fallbackLang = this._resolveFallbackLang({ defaults, legacyBindings, parsed })

    return {
      autoShortcut,
      fallbackLang,
      historyLimit: parsed.historyLimit ?? defaults.historyLimit,
      languageBindings: bindings,
      loadingBleepDelayMs: this._resolveLoadingBleepDelayMs({
        defaults: defaults.loadingBleepDelayMs,
        raw: parsed.loadingBleepDelayMs,
      }),
      macOsVoiceLanguages: this._resolveMacOsVoiceLanguages({
        defaults: defaults.macOsVoiceLanguages,
        raw: parsed.macOsVoiceLanguages,
      }),
      rate,
      schemaVersion: constant().settings.currentSchemaVersion,
      shouldBleepWhileLoadingModel: parsed.shouldBleepWhileLoadingModel ?? defaults.shouldBleepWhileLoadingModel,
      shouldCloseToTray: parsed.shouldCloseToTray ?? defaults.shouldCloseToTray,
      shouldStartHidden: parsed.shouldStartHidden ?? parsed.startHidden ?? defaults.shouldStartHidden,
      stopShortcut,
      textPreprocessing: this._migrateTextPreprocessing({ defaults: defaults.textPreprocessing, parsed }),
      theme: parsed.theme ?? defaults.theme,
      voiceIdleUnloadMinutes: this._resolveVoiceIdleUnloadMinutes({
        defaults: defaults.voiceIdleUnloadMinutes,
        raw: parsed.voiceIdleUnloadMinutes,
      }),
    }
  }

  protected _resolveLoadingBleepDelayMs(params: { defaults: number; raw: unknown }): number {
    const { defaults, raw } = params
    if (typeof raw !== 'number' || Number.isNaN(raw)) {
      return defaults
    }

    return loadingBleepDelayUtil.clampDelayMs(raw)
  }

  protected _resolveVoiceIdleUnloadMinutes(params: { defaults: number; raw: unknown }): number {
    const { defaults, raw } = params
    if (!voiceIdleUnloadUtil.isSelectable(raw)) {
      return defaults
    }

    return raw
  }

  protected _resolveMacOsVoiceLanguages(params: {
    defaults: string[] | undefined
    raw: unknown
  }): string[] | undefined {
    const { defaults, raw } = params
    if (raw === undefined) {
      return undefined
    }
    if (!Array.isArray(raw)) {
      return defaults
    }

    return raw.filter((code): code is string => {
      return typeof code === 'string'
    })
  }

  protected _resolveFallbackLang(params: {
    parsed: Partial<Settings> & LegacySettings
    legacyBindings: PersistedLanguageBinding[] | null
    defaults: Settings
  }): string {
    if (params.parsed.fallbackLang !== undefined) {
      return params.parsed.fallbackLang
    }
    if (params.legacyBindings !== null) {
      return 'en'
    }

    return params.defaults.fallbackLang
  }

  protected _persistSettingsToDisk(): void {
    try {
      fs.writeFileSync(this._settingsFilePath(), JSON.stringify(this._cache, null, 2), 'utf8')
    } catch (err) {
      logger().error('Failed to save settings:', err)
    }
  }
}

export const settingsDalSingleton = singletonPattern(() => new SettingsDal())
