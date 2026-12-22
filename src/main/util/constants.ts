import { LogLevel } from '@beecode/msh-logger'
import { singletonPattern } from '@beecode/msh-util/singleton/pattern'
import { app } from 'electron'

import packageJson from '#packageJson' with { type: 'json' }
import { objectUtil } from '#src/main/util/object-util'
import { BracketType, type Settings, TextPreprocessingStrategy } from '#src/shared/types'
import { DEFAULT_ENGLISH_VOICE_NAME, DEFAULT_SERBIAN_VOICE_NAME } from '#src/shared/voice/default-voice'

export const APP_NAME = 'Text Lantern'

function appDisplayName(): string {
  if (app.isPackaged) {
    return APP_NAME
  }

  return `${APP_NAME} (dev)`
}

export const APP_DISPLAY_NAME = appDisplayName()

export const constant = singletonPattern(() => {
  const serbianVoiceName = DEFAULT_SERBIAN_VOICE_NAME
  const englishVoiceName = DEFAULT_ENGLISH_VOICE_NAME
  const macOsLanguageCodeAliases: Record<string, string | undefined> = { nb: 'no', nn: 'no' }
  const defaultHistoryEntryLimit = 5
  const currentSettingsSchemaVersion = 5
  const defaultSettings: Settings = {
    autoShortcut: 'CommandOrControl+Shift+R',
    fallbackLang: '',
    historyLimit: defaultHistoryEntryLimit,
    languageBindings: [],
    loadingBleepDelayMs: 1000,
    rate: 1.0,
    schemaVersion: currentSettingsSchemaVersion,
    shouldBleepWhileLoadingModel: true,
    shouldCloseToTray: false,
    shouldStartHidden: true,
    stopShortcut: 'CommandOrControl+Shift+Q',
    textPreprocessing: {
      droppedBracketTypes: [BracketType.ROUND, BracketType.SQUARE, BracketType.CURLY],
      isEnabled: true,
      isEnabledByStrategy: {
        [TextPreprocessingStrategy.CAP_CHARACTERS]: true,
        [TextPreprocessingStrategy.DROP_BRACKET_CHARACTERS]: true,
        [TextPreprocessingStrategy.FORMAT_NUMBERS]: false,
        [TextPreprocessingStrategy.SHORTEN_LONG_PATHS]: false,
        [TextPreprocessingStrategy.SPEAK_TAGS]: false,
        [TextPreprocessingStrategy.SPLIT_CAMEL_CASE]: false,
        [TextPreprocessingStrategy.STRIP_BRACKET_CONTENT]: false,
        [TextPreprocessingStrategy.STRIP_CITATIONS]: true,
        [TextPreprocessingStrategy.STRIP_CODE_BLOCKS]: true,
        [TextPreprocessingStrategy.STRIP_DECORATIONS]: true,
        [TextPreprocessingStrategy.STRIP_EMAILS]: true,
        [TextPreprocessingStrategy.STRIP_IMAGES]: true,
        [TextPreprocessingStrategy.STRIP_INLINE_CODE]: true,
        [TextPreprocessingStrategy.STRIP_LIST_MARKERS]: true,
        [TextPreprocessingStrategy.STRIP_TAGS]: true,
        [TextPreprocessingStrategy.STRIP_URL_PREFIXES]: true,
        [TextPreprocessingStrategy.TERMINATE_LINES]: true,
        [TextPreprocessingStrategy.TIDY_WHITESPACE]: true,
        [TextPreprocessingStrategy.UNWRAP_LINKS]: true,
      },
      longPathSegmentKeepCount: 2,
      maxChars: 6000,
      shouldKeepImageAltText: true,
      strippedBracketTypes: [BracketType.ROUND, BracketType.SQUARE, BracketType.CURLY],
    },
    theme: 'system',
    voiceIdleUnloadMinutes: 10,
  }

  return objectUtil.deepFreeze({
    configBackup: {
      appIdentifier: packageJson.name,
      currentSchemaVersion: 2,
      defaultFileName: 'text-lantern-config.json',
    },
    download: {
      progressIntervalMs: 150,
    },
    history: {
      defaultEntryLimit: defaultHistoryEntryLimit,
    },
    kokoroEngine: {
      downloadTimeoutMs: 900000,
      markerFileSuffix: '.installed',
      modelBaseUrl: 'https://huggingface.co/onnx-community/Kokoro-82M-v1.0-ONNX/resolve/main',
      modelFiles: [
        { path: 'config.json', sizeBytes: 44 },
        { path: 'tokenizer.json', sizeBytes: 3497 },
        { path: 'tokenizer_config.json', sizeBytes: 113 },
        { path: 'onnx/model_quantized.onnx', sizeBytes: 92361116 },
      ],
    },
    logger: {
      defaultLogLevel: LogLevel.INFO,
    },
    macOsSpeech: {
      defaultRateWpm: 180,
      defaultsCommandPath: '/usr/bin/defaults',
      embeddedCommandNeutralizedOpenTag: '[ [',
      embeddedCommandOpenTag: '[[',
      filePollIntervalMs: 40,
      firstAudioFilePollIntervalMs: 10,
      languageCodeAliases: macOsLanguageCodeAliases,
      listVoicesArgs: ['-v', '?'],
      maxHeaderBytes: 16384,
      outputDataFormat: 'LEI16@22050',
      outputSampleRateHz: 22050,
      preferencesArgs: ['export', 'com.apple.speech.voice.prefs', '-'],
      preparedVoiceTtlMs: 5000,
      readChunkBytes: 262144,
      sayCommandPath: '/usr/bin/say',
      selectedVoiceCreatorRegex: /<key>SelectedVoiceCreator<\/key>\s*<integer>(\d+)<\/integer>/,
      selectedVoiceIdRegex: /<key>SelectedVoiceID<\/key>\s*<integer>(\d+)<\/integer>/,
      selectedVoiceNameRegex: /<key>SelectedVoiceName<\/key>\s*<string>([^<]+)<\/string>/,
      stderrExcerptChars: 200,
      stderrTailChars: 2000,
      voiceListLineRegex: /^(.+?)\s+([a-z]{2,3}_[A-Z0-9]{2,3})\b/,
      voiceListTtlMs: 30 * 1000,
      voicePreviewText: 'This is a test for the Mac native voice, {voice}.',
      voiceRateEntryRegex: /<integer>(\d+)<\/integer>\s*<integer>(\d+)<\/integer>\s*<integer>(\d+)<\/integer>/g,
    },
    macPermissions: {
      accessibilitySettingsUrl:
        'x-apple.systempreferences:com.apple.settings.PrivacySecurity.extension?Privacy_Accessibility',
      accessibilityTccService: 'Accessibility',
      automationSettingsUrl:
        'x-apple.systempreferences:com.apple.settings.PrivacySecurity.extension?Privacy_Automation',
      automationTccService: 'AppleEvents',
      fallbackBundleId: 'com.text-lantern.app',
    },
    mainWindow: {
      darkBackground: '#12131C',
      lightBackground: '#F5F6FA',
    },
    piperEngine: {
      downloadTimeoutMs: 900000,
      englishVoiceName,
      piperVoicesBaseUrl: 'https://huggingface.co/rhasspy/piper-voices/resolve/main',
      piperVoicesTreeApiUrl: 'https://huggingface.co/api/models/rhasspy/piper-voices/tree/main',
      searchMaxLanguageCount: 3,
      serbianVoiceName,
      serbianVoicesRepoUrl: 'https://huggingface.co/phantom9623/piper-serbian-tts/resolve/main',
    },
    piperServer: {
      cancelGraceMs: 800,
      defaultSampleRateHz: 16000,
      startupMaxAttempts: 3,
      startupTimeoutMs: 15000,
      stderrTailChars: 2000,
    },
    projectName: packageJson.name,
    projectVersion: packageJson.version,
    settings: {
      currentSchemaVersion: currentSettingsSchemaVersion,
      defaultSettings,
    },
    textSelection: {
      copyPollStepMs: 10,
      copyTimeoutMs: 1000,
      modifierReleaseTimeoutMs: 1500,
      permissionDeniedMarkers: ['-1743', 'not authorized', 'assistive', 'apple events', 'not allowed'],
      selfCopyingApp: {
        bundleIds: ['com.tmux-companion.app'],
        copyTimeoutMs: 300,
      },
    },
    tts: {
      audioFrameBytes: 4096,
      maxAudioFrameBytes: 16384,
    },
    update: {
      checkTimeoutMs: 10000,
      latestReleaseApiUrl: 'https://api.github.com/repos/beecode-rs/text-lantern/releases/latest',
      resumeCheckDelayMs: 15000,
      staleAfterMs: 24 * 60 * 60 * 1000,
    },
  })
})
