import { Play, Square } from 'lucide-react'
import { useEffect } from 'react'

import { useVoicePreviewStore } from '#src/renderer/src/store/voice-preview'

export function VoicePreviewButton({ voiceId }: { voiceId: string }): React.JSX.Element {
  const init = useVoicePreviewStore((s) => {
    return s.init
  })
  const isPlaying = useVoicePreviewStore((s) => {
    return s.isVoicePlaying(voiceId)
  })
  const preview = useVoicePreviewStore((s) => {
    return s.preview
  })
  const stop = useVoicePreviewStore((s) => {
    return s.stop
  })

  useEffect(() => {
    init()
  }, [init])

  if (isPlaying) {
    return (
      <button
        type="button"
        onClick={() => {
          void stop()
        }}
        title="Stop"
        className="p-1.5 rounded-md bg-logo-primary text-logo-stroke hover:opacity-90 transition-opacity"
      >
        <Square size={13} className="fill-current" />
      </button>
    )
  }

  return (
    <button
      type="button"
      onClick={() => {
        void preview(voiceId)
      }}
      title="Play sample"
      className="p-1.5 rounded-md text-text/70 hover:bg-logo-primary hover:text-logo-stroke transition-colors"
    >
      <Play size={14} />
    </button>
  )
}
