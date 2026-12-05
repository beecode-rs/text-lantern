import { useMemo } from 'react'

import {
  type MacOsLanguageOption,
  MacOsLanguagePicker,
} from '#src/renderer/src/component/settings/mac-os-language-picker'
import { ModelCard } from '#src/renderer/src/component/ui/model-card'
import { voiceLangUtil } from '#src/renderer/src/lib/voice-lang'
import { useModelsStore } from '#src/renderer/src/store/models'
import { useSettingsStore } from '#src/renderer/src/store/settings'
import { languageCatalogSingleton } from '#src/shared/language/language-catalog'
import { TtsProvider, type Voice } from '#src/shared/types'
import { voiceIdParser } from '#src/shared/voice/voice-id'

export function MacOsPage(): React.JSX.Element {
  const voices = useModelsStore((s) => {
    return s.voices
  })
  const isLoading = useModelsStore((s) => {
    return s.isLoading
  })
  const settings = useSettingsStore((s) => {
    return s.settings
  })
  const update = useSettingsStore((s) => {
    return s.update
  })

  const macOsVoices = useMemo(() => {
    return voices.filter((voice) => {
      return voice.provider === TtsProvider.MACOS
    })
  }, [voices])
  const languages = useMemo((): MacOsLanguageOption[] => {
    const voiceCountByCode = macOsVoices.reduce<Record<string, number>>((counts, voice) => {
      return { ...counts, [voice.lang]: (counts[voice.lang] ?? 0) + 1 }
    }, {})

    return Object.entries(voiceCountByCode)
      .map(([code, voiceCount]) => {
        return { code, label: languageCatalogSingleton().getDisplayName({ code }), voiceCount }
      })
      .sort((first, second) => {
        return first.label.localeCompare(second.label)
      })
  }, [macOsVoices])
  const availableCodes = useMemo(() => {
    return languages.map((language) => {
      return language.code
    })
  }, [languages])

  if (!settings) {
    return <></>
  }

  const { macOsVoiceLanguages } = settings
  const selectedCodes = voiceLangUtil.resolveSelectedMacOsVoiceLanguages({ availableCodes, macOsVoiceLanguages })
  const offeredVoices = macOsVoices.filter((voice) => {
    return voiceLangUtil.isVoiceOffered({ macOsVoiceLanguages, voice })
  })

  return (
    <div className="flex flex-col gap-3">
      <p className="text-sm text-text/55">
        These are the voices that come with macOS, the same ones Speak Selection (Option+Esc) uses. Press play next to a
        voice to hear a sample. The one marked <strong>system voice</strong> is your macOS system voice, and it reads at
        the rate set in Spoken Content. Pair a voice with its language in <strong>Languages</strong>, then read with
        your shortcut as usual. macOS also lists voices that are not downloaded yet: until you add them under System
        Settings → Accessibility → Spoken Content → System Voice → Manage Voices, it reads them with the system voice
        instead.
      </p>

      {languages.length > 0 && (
        <MacOsLanguagePicker
          languages={languages}
          selectedCodes={selectedCodes}
          onSelectAll={() => {
            void update({ macOsVoiceLanguages: undefined })
          }}
          onSelectNone={() => {
            void update({ macOsVoiceLanguages: [] })
          }}
          onToggle={toggleLanguage}
        />
      )}

      <section className="flex flex-col gap-2">
        <h2 className="text-sm font-medium text-text/60 px-1">{getVoiceCountLabel({ count: offeredVoices.length })}</h2>
        {getVoiceList({ isLoading, macOsVoiceCount: macOsVoices.length, voices: offeredVoices })}
      </section>
    </div>
  )

  function toggleLanguage(code: string): void {
    void update({
      macOsVoiceLanguages: voiceLangUtil.toggleMacOsVoiceLanguage({ availableCodes, code, macOsVoiceLanguages }),
    })
  }

  function getVoiceCountLabel(params: { count: number }): string {
    if (params.count === 0) {
      return 'Voices'
    }

    return `Voices (${String(params.count)})`
  }

  function getVoiceList(params: { isLoading: boolean; macOsVoiceCount: number; voices: Voice[] }): React.JSX.Element {
    if (params.isLoading) {
      return <p className="text-sm text-text/50 px-1 py-6 text-center">Loading voices…</p>
    }
    if (params.voices.length === 0) {
      return (
        <p className="text-sm text-text/50 px-1 py-6 text-center">
          {getEmptyMessage({ macOsVoiceCount: params.macOsVoiceCount })}
        </p>
      )
    }

    return (
      <div className="flex flex-col gap-2">
        {params.voices.map((voice) => {
          const id = voiceIdParser.build({ name: voice.name, provider: voice.provider })

          return <ModelCard key={id} voice={voice} />
        })}
      </div>
    )
  }

  function getEmptyMessage(params: { macOsVoiceCount: number }): string {
    if (params.macOsVoiceCount === 0) {
      return 'No macOS voices were found. Add voices in System Settings → Accessibility → Spoken Content.'
    }

    return 'No language is selected, so no macOS voice is offered. Tick a language above or choose All languages.'
  }
}
