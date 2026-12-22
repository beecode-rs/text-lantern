import { Volume2 } from 'lucide-react'
import { useRef } from 'react'

import { Row } from '#src/renderer/src/component/ui/row'
import { Select } from '#src/renderer/src/component/ui/select'
import { SettingsGroup } from '#src/renderer/src/component/ui/settings-group'
import { Slider } from '#src/renderer/src/component/ui/slider'
import { Toggle } from '#src/renderer/src/component/ui/toggle'
import { WaitingBeeper } from '#src/renderer/src/lib/waiting-beeper'
import { useSettingsStore } from '#src/renderer/src/store/settings'
import { loadingBleepDelayUtil } from '#src/shared/audio-feedback/loading-bleep-delay-util'
import { voiceIdleUnloadUtil } from '#src/shared/voice/voice-idle-unload-util'

export function GeneralTabSpeech(): React.JSX.Element {
  const settings = useSettingsStore((s) => s.settings)
  const beeperRef = useRef<WaitingBeeper | null>(null)
  beeperRef.current ??= new WaitingBeeper()
  const update = useSettingsStore((s) => s.update)

  if (!settings) {
    return <></>
  }

  return (
    <>
      <SettingsGroup title="Speech" description="Higher reads faster. 1.0× is normal speed.">
        <Row title="Speed" description={getSpeedDescription({ rate: settings.rate })}>
          <Slider
            value={settings.rate}
            min={0.5}
            max={3}
            step={0.05}
            onChange={(v) => {
              void update({ rate: v })
            }}
            format={(v) => {
              return `${v.toFixed(2)}×`
            }}
          />
        </Row>
      </SettingsGroup>

      <SettingsGroup
        title="Audio feedback"
        description="A soft repeating tone while the selected text is being prepared, so you know the app is working."
      >
        <Row title="Loading bleep" description={getBleepDescription({ delayMs: settings.loadingBleepDelayMs })}>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => {
                beeperRef.current?.preview()
              }}
              className="inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-medium rounded-lg border border-mid-gray/40 bg-mid-gray/10 hover:bg-mid-gray/20 transition-colors"
            >
              <Volume2 size={13} />
              Preview
            </button>
            <Toggle
              checked={settings.shouldBleepWhileLoadingModel}
              onChange={(v) => {
                void update({ shouldBleepWhileLoadingModel: v })
              }}
              ariaLabel="Loading bleep"
            />
          </div>
        </Row>
        <Row title="Bleep delay" description="How long to wait after the shortcut before the first bleep.">
          <Slider
            value={settings.loadingBleepDelayMs}
            min={loadingBleepDelayUtil.minMs}
            max={loadingBleepDelayUtil.maxMs}
            step={loadingBleepDelayUtil.stepMs}
            disabled={!settings.shouldBleepWhileLoadingModel}
            onChange={(v) => {
              void update({ loadingBleepDelayMs: v })
            }}
            format={(v) => {
              return `${(v / 1000).toFixed(1)} s`
            }}
          />
        </Row>
      </SettingsGroup>

      <SettingsGroup title="Memory">
        <Row
          title="Keep voices loaded"
          description="Piper and Kokoro voices are unloaded after this long without reading to free memory; the first reading after that starts a few seconds later."
        >
          <Select
            value={String(settings.voiceIdleUnloadMinutes)}
            options={voiceIdleUnloadUtil.selectableMinutes.map((minutes) => {
              if (minutes === voiceIdleUnloadUtil.neverMinutes) {
                return { label: 'Always', value: String(minutes) }
              }

              return { label: `${String(minutes)} minutes`, value: String(minutes) }
            })}
            onChange={(minutes) => {
              void update({ voiceIdleUnloadMinutes: Number(minutes) })
            }}
            ariaLabel="Keep voices loaded"
          />
        </Row>
      </SettingsGroup>
    </>
  )

  function getBleepDescription(params: { delayMs: number }): string {
    if (params.delayMs === 0) {
      return 'Plays right away until the reading starts.'
    }

    return `Plays when preparing takes longer than ${(params.delayMs / 1000).toFixed(1)} s.`
  }

  function getSpeedDescription(params: { rate: number }): string {
    if (params.rate > 1.001) {
      return `${params.rate.toFixed(2)}× · Faster`
    }
    if (params.rate < 0.999) {
      return `${params.rate.toFixed(2)}× · Slower`
    }

    return `${params.rate.toFixed(2)}× · Normal`
  }
}
