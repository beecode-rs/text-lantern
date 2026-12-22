import { LifeCycle } from '@beecode/msh-app-boot'
import { powerMonitor } from 'electron'

import { ttsServiceSingleton } from '#src/main/business/service/tts-service'
import { updateServiceSingleton } from '#src/main/business/service/update-service'
import { shortcutsSingleton } from '#src/main/lib/shortcuts'
import { constant } from '#src/main/util/constants'
import { logger } from '#src/main/util/logger'
import { TtsState } from '#src/shared/types'

export class PowerLifeCycle extends LifeCycle {
  protected _updateCheckTimer: NodeJS.Timeout | undefined

  constructor() {
    super({ name: 'Power' })
  }

  protected _createFn(): Promise<void> {
    powerMonitor.on('suspend', this._stopActiveReading)
    powerMonitor.on('lock-screen', this._stopActiveReading)
    powerMonitor.on('resume', this._recoverFromSleep)

    return Promise.resolve()
  }

  protected _destroyFn(): Promise<void> {
    powerMonitor.off('suspend', this._stopActiveReading)
    powerMonitor.off('lock-screen', this._stopActiveReading)
    powerMonitor.off('resume', this._recoverFromSleep)
    clearTimeout(this._updateCheckTimer)

    return Promise.resolve()
  }

  protected readonly _stopActiveReading = (): void => {
    const { state } = ttsServiceSingleton().getStatus()
    if (state === TtsState.ERROR) {
      ttsServiceSingleton().silencePlayback()

      return
    }
    if (state !== TtsState.LISTENING && state !== TtsState.SYNTHESIZING && state !== TtsState.READING) {
      return
    }
    void ttsServiceSingleton().stop()
  }

  protected readonly _recoverFromSleep = (): void => {
    shortcutsSingleton().registerAll()
    clearTimeout(this._updateCheckTimer)
    this._updateCheckTimer = setTimeout(() => {
      void updateServiceSingleton()
        .checkIfStale()
        .catch((error: unknown) => {
          logger().warn('Update check after resume failed:', error)
        })
    }, constant().update.resumeCheckDelayMs)
  }
}
