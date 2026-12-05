import { Trash2 } from 'lucide-react'

import { StarBadge } from '#src/renderer/src/component/ui/star-badge'
import { VoicePreviewButton } from '#src/renderer/src/component/ui/voice-preview-button'
import { formatSingleton } from '#src/renderer/src/lib/format'
import { languageCatalogSingleton } from '#src/shared/language/language-catalog'
import { TtsProvider, type Voice } from '#src/shared/types'
import { voiceIdParser } from '#src/shared/voice/voice-id'
import { voiceLabelUtil } from '#src/shared/voice/voice-label'

export function ModelCard({ voice, onDelete }: { voice: Voice; onDelete?: () => void }): React.JSX.Element {
  const voiceId = voiceIdParser.build({ name: voice.name, provider: voice.provider })
  const isBuiltIntoMacOs = voice.provider === TtsProvider.MACOS

  return (
    <div className="flex items-center gap-3 px-4 py-3 border border-mid-gray/25 rounded-xl bg-mid-gray/5">
      <div className="min-w-0 flex-1">
        <div className="flex items-center gap-2">
          <span className="text-sm font-medium truncate selectable">{voice.name}</span>
          <span className="text-[10px] font-semibold uppercase tracking-wide text-text/45">
            {voiceLabelUtil.providerLabel({ provider: voice.provider })}
          </span>
          {voice.isSystemVoice === true && <StarBadge>system voice</StarBadge>}
          {voice.isInUse && <StarBadge>in use</StarBadge>}
        </div>
        <div className="text-xs text-text/55 mt-0.5">{getDetail({ voice })}</div>
      </div>
      <div className="flex items-center gap-1.5 shrink-0">
        {isBuiltIntoMacOs && <VoicePreviewButton voiceId={voiceId} />}
        {!isBuiltIntoMacOs && (
          <button
            type="button"
            onClick={onDelete}
            title="Delete voice"
            className="p-1.5 rounded-md text-red-500 hover:text-red-600 hover:bg-red-500/10 transition-colors"
          >
            <Trash2 size={15} />
          </button>
        )}
      </div>
    </div>
  )

  function getDetail(params: { voice: Voice }): React.JSX.Element {
    if (params.voice.provider === TtsProvider.MACOS) {
      return <>{getMacOsLanguageLabel({ voice: params.voice })} · Built into macOS</>
    }

    return (
      <>
        {languageCatalogSingleton().getDisplayName({ code: params.voice.lang })} ·{' '}
        {formatSingleton().formatBytes(params.voice.sizeBytes)}
        {!params.voice.hasJson && <span className="text-red-500"> · missing .json</span>}
      </>
    )
  }

  function getMacOsLanguageLabel(params: { voice: Voice }): string {
    const languageName = languageCatalogSingleton().getDisplayName({ code: params.voice.lang })
    const region = params.voice.locale?.split('_')[1]
    if (!region) {
      return languageName
    }

    return `${languageName} (${region})`
  }
}
