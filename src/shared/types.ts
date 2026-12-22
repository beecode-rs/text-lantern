import type { KokoroVoice } from '#src/shared/voice/kokoro-voice-catalog'

export interface LanguageBinding {
  id: string
  langCode: string
  voice: string
  shortcut: string
  shouldOverrideRate: boolean
  rateOverride: number
}

export type Lang = 'auto' | (string & {})

export type ThemePreference = 'system' | 'light' | 'dark'

export interface Settings {
  languageBindings: LanguageBinding[]
  fallbackLang: string
  autoShortcut: string
  stopShortcut: string
  rate: number
  shouldBleepWhileLoadingModel: boolean
  loadingBleepDelayMs: number
  shouldStartHidden: boolean
  shouldCloseToTray: boolean
  theme: ThemePreference
  historyLimit: number
  macOsVoiceLanguages?: string[]
  schemaVersion: number
  textPreprocessing: TextPreprocessing
  voiceIdleUnloadMinutes: number
}

export enum TtsProvider {
  KOKORO = 'KOKORO',
  MACOS = 'MACOS',
  PIPER = 'PIPER',
}

export enum TextPreprocessingStrategy {
  SPEAK_TAGS = 'SPEAK_TAGS',
  STRIP_CODE_BLOCKS = 'STRIP_CODE_BLOCKS',
  STRIP_INLINE_CODE = 'STRIP_INLINE_CODE',
  STRIP_IMAGES = 'STRIP_IMAGES',
  UNWRAP_LINKS = 'UNWRAP_LINKS',
  STRIP_TAGS = 'STRIP_TAGS',
  STRIP_EMAILS = 'STRIP_EMAILS',
  STRIP_URL_PREFIXES = 'STRIP_URL_PREFIXES',
  STRIP_CITATIONS = 'STRIP_CITATIONS',
  TERMINATE_LINES = 'TERMINATE_LINES',
  STRIP_LIST_MARKERS = 'STRIP_LIST_MARKERS',
  STRIP_BRACKET_CONTENT = 'STRIP_BRACKET_CONTENT',
  DROP_BRACKET_CHARACTERS = 'DROP_BRACKET_CHARACTERS',
  STRIP_DECORATIONS = 'STRIP_DECORATIONS',
  SHORTEN_LONG_PATHS = 'SHORTEN_LONG_PATHS',
  SPLIT_CAMEL_CASE = 'SPLIT_CAMEL_CASE',
  TIDY_WHITESPACE = 'TIDY_WHITESPACE',
  CAP_CHARACTERS = 'CAP_CHARACTERS',
  FORMAT_NUMBERS = 'FORMAT_NUMBERS',
}

export enum BracketType {
  ROUND = 'ROUND',
  SQUARE = 'SQUARE',
  CURLY = 'CURLY',
  ANGLE = 'ANGLE',
}

export interface TextPreprocessing {
  droppedBracketTypes: BracketType[]
  isEnabled: boolean
  isEnabledByStrategy: Record<TextPreprocessingStrategy, boolean>
  longPathSegmentKeepCount: number
  maxChars: number
  shouldKeepImageAltText: boolean
  strippedBracketTypes: BracketType[]
}

export type TextPreprocessingPatch = Partial<Omit<TextPreprocessing, 'isEnabledByStrategy'>> & {
  isEnabledByStrategy?: Partial<Record<TextPreprocessingStrategy, boolean>>
}

export interface PreprocessTextResult {
  langCode: string | null
  text: string
}

export interface Voice {
  name: string
  hasJson: boolean
  sizeBytes: number
  lang: string
  isInUse: boolean
  provider: TtsProvider
  locale?: string
  isSystemVoice?: boolean
}

export interface RemoteVoice {
  name: string
  lang: string
  quality: string
  sizeBytes: number
  provider: TtsProvider
}

export type VoiceDownloadState = 'downloading' | 'done' | 'error'

export interface VoiceDownload {
  progress: number
  state: VoiceDownloadState
}

export enum MacPermission {
  ACCESSIBILITY = 'ACCESSIBILITY',
  AUTOMATION = 'AUTOMATION',
}

export interface MacPermissionReport {
  isDevBuild: boolean
  missingMacPermissions: MacPermission[]
}

export interface MacPermissionResetResult {
  errorMessage: string | null
  success: boolean
}

export enum TtsState {
  IDLE = 'IDLE',
  LISTENING = 'LISTENING',
  SYNTHESIZING = 'SYNTHESIZING',
  READING = 'READING',
  ERROR = 'ERROR',
}

export type TtsStatus =
  | { state: TtsState.IDLE }
  | { state: TtsState.LISTENING }
  | { state: TtsState.SYNTHESIZING; voice: string }
  | { state: TtsState.READING; voice: string }
  | { state: TtsState.ERROR; error: string; missingMacPermissions?: MacPermission[] }

export interface HistoryEntry {
  id: string
  text: string
  voice: string
  createdAt: number
}

export interface TtsSpeakOptions {
  shouldSkipHistory?: boolean
}

export interface ConfigBackup {
  app: string
  schemaVersion: number
  exportedAt: number
  settings: Settings
  voices: string[]
}

export interface ConfigImportResult {
  didSucceed: boolean
  didCancel: boolean
  failedVoices: string[]
  errorMessage: string | null
}

export type UpdateCheckState = 'idle' | 'checking' | 'upToDate' | 'updateAvailable' | 'error'

export enum UpdateErrorKind {
  HTTP_ERROR = 'HTTP_ERROR',
  INVALID_RESPONSE = 'INVALID_RESPONSE',
  NETWORK = 'NETWORK',
  RATE_LIMITED = 'RATE_LIMITED',
  TIMEOUT = 'TIMEOUT',
  UNKNOWN = 'UNKNOWN',
}

export interface UpdateAsset {
  name: string
  sizeBytes: number
  url: string
}

export interface UpdateCheckError {
  kind: UpdateErrorKind
  message: string | null
  rateLimitResetAt: number | null
  statusCode: number | null
}

export type UpdateDownloadStatus = 'idle' | 'downloading' | 'installing' | 'restart-required' | 'completed' | 'error'

export interface UpdateDownloadProgress {
  errorMessage?: string
  filePath?: string
  receivedBytes: number
  state: UpdateDownloadStatus
  totalBytes: number
}

export interface UpdateDownloadResult {
  filePath: string | null
  outcome: 'installer-opened' | 'release-page' | 'restart-required'
}

export type UpdateInstallType = 'appImage' | 'deb' | 'dev' | 'dmg' | 'exe' | 'unsupported'

export interface UpdateStatus {
  asset: UpdateAsset | null
  currentVersion: string
  error: UpdateCheckError | null
  latestVersion: string | null
  releaseUrl: string
  state: UpdateCheckState
}

export interface TtsApi {
  getSettings(): Promise<Settings>
  updateSettings(patch: Partial<Settings>): Promise<Settings>

  listVoices(): Promise<Voice[]>
  isEngineInstalled(): Promise<boolean>
  installEngine(voiceNames: string[]): Promise<boolean>
  downloadVoice(id: string): Promise<Voice[]>
  downloadVoiceFromUrl(url: string): Promise<Voice[]>
  deleteVoice(id: string): Promise<Voice[]>
  searchVoices(query: string): Promise<RemoteVoice[]>
  getKokoroCatalog(): Promise<KokoroVoice[]>
  openModelsFolder(): Promise<boolean>

  getTtsStatus(): Promise<TtsStatus>
  speak(lang: Lang, text?: string, options?: TtsSpeakOptions): Promise<boolean>
  stop(): Promise<boolean>
  playbackEnded(runId: number): Promise<boolean>
  playerReady(): Promise<boolean>
  previewVoice(voice: string): Promise<boolean>
  preprocessText(lang: Lang, text: string): Promise<PreprocessTextResult>

  reregisterShortcuts(): Promise<boolean>
  showSettings(): Promise<void>
  isWindowVisible(): Promise<boolean>
  onWindowVisibilityChanged(cb: (isVisible: boolean) => void): () => void
  openMacSettingsPane(pane: MacPermission): Promise<boolean>
  checkMacPermissions(): Promise<MacPermissionReport>
  resetMacPermissions(): Promise<MacPermissionResetResult>

  exportConfig(): Promise<boolean>
  importConfig(): Promise<ConfigImportResult>

  getUpdateStatus(): Promise<UpdateStatus>
  checkForUpdate(): Promise<UpdateStatus>
  downloadUpdate(): Promise<UpdateDownloadResult>
  restartUpdate(): Promise<boolean>
  onUpdateChanged(cb: (status: UpdateStatus) => void): () => void
  onDownloadChanged(cb: (progress: UpdateDownloadProgress) => void): () => void

  onConfigLog(cb: (line: string) => void): () => void
  onConfigProgress(cb: (p: { name: string; progress: number }) => void): () => void

  getHistory(): Promise<HistoryEntry[]>
  clearHistory(): Promise<boolean>
  removeHistoryEntry(id: string): Promise<boolean>

  onSettingsChanged(cb: (s: Settings) => void): () => void
  onTtsStatus(cb: (s: TtsStatus) => void): () => void
  onAudioStart(cb: (p: { runId: number; sampleRate: number; voice: string }) => void): () => void
  onAudioChunk(cb: (samples: Uint8Array) => void): () => void
  onAudioEnd(cb: () => void): () => void
  onStopPlayback(cb: () => void): () => void
  onModelsLog(cb: (line: string) => void): () => void
  onModelsProgress(cb: (p: { id: string; name: string; progress: number }) => void): () => void
  onHistoryChanged(cb: (entries: HistoryEntry[]) => void): () => void
}
