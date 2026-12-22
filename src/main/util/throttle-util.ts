export class ThrottleUtil<T> {
  protected _lastEmittedAtMs: number | undefined = undefined

  protected _pending: { value: T } | undefined = undefined

  protected readonly _intervalMs: number

  protected readonly _onEmit: (value: T) => void

  constructor(params: { intervalMs: number; onEmit: (value: T) => void }) {
    const { intervalMs, onEmit } = params
    this._intervalMs = intervalMs
    this._onEmit = onEmit
  }

  push(value: T): void {
    this._pending = { value }
    if (this._isIntervalElapsed()) {
      this.flush()
    }
  }

  flush(): void {
    const pending = this._pending
    if (pending === undefined) {
      return
    }
    this._pending = undefined
    this._lastEmittedAtMs = Date.now()
    this._onEmit(pending.value)
  }

  protected _isIntervalElapsed(): boolean {
    if (this._lastEmittedAtMs === undefined) {
      return true
    }

    return Date.now() - this._lastEmittedAtMs >= this._intervalMs
  }
}
