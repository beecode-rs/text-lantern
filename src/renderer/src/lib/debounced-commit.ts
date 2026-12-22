export class DebouncedCommit<Value> {
  protected _ownerValue: Value
  protected _pending?: { value: Value }
  protected _timer?: ReturnType<typeof setTimeout>
  protected readonly _commit: (value: Value) => void
  protected readonly _delayMs: number

  constructor(params: { commit: (value: Value) => void; delayMs: number; ownerValue: Value }) {
    const { commit, delayMs, ownerValue } = params
    this._commit = commit
    this._delayMs = delayMs
    this._ownerValue = ownerValue
  }

  schedule(value: Value): void {
    this._pending = { value }
    clearTimeout(this._timer)
    this._timer = setTimeout(() => {
      this.flush()
    }, this._delayMs)
  }

  flush(): void {
    clearTimeout(this._timer)
    const pending = this._pending
    this._pending = undefined
    if (pending === undefined || pending.value === this._ownerValue) {
      return
    }
    this._ownerValue = pending.value
    this._commit(pending.value)
  }

  hasPending(): boolean {
    return this._pending !== undefined
  }

  syncOwnerValue(value: Value): void {
    this._ownerValue = value
  }
}
