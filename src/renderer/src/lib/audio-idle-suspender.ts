const IDLE_SUSPEND_DELAY_MS = 3000

export class AudioIdleSuspender {
  protected _timer: ReturnType<typeof setTimeout> | null = null

  schedule(context: AudioContext): void {
    this.cancel()
    this._timer = setTimeout(() => {
      this._timer = null
      void context.suspend()
    }, IDLE_SUSPEND_DELAY_MS)
  }

  cancel(): void {
    if (this._timer === null) {
      return
    }
    clearTimeout(this._timer)
    this._timer = null
  }
}
