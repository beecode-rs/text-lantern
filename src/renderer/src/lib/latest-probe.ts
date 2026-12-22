export class LatestProbe<Reply> {
  protected _inFlightCount = 0
  protected _latestTicket = 0
  protected _startedAt?: number
  protected readonly _apply: (reply: Reply) => void
  protected readonly _minGapMs: number
  protected readonly _probe: () => Promise<Reply>

  constructor(params: { apply: (reply: Reply) => void; minGapMs: number; probe: () => Promise<Reply> }) {
    const { apply, minGapMs, probe } = params
    this._apply = apply
    this._minGapMs = minGapMs
    this._probe = probe
  }

  async runIfDue(): Promise<void> {
    if (this._inFlightCount > 0 || this._hasStartedRecently()) {
      return
    }
    await this.runNow()
  }

  async runNow(): Promise<void> {
    this._latestTicket += 1
    const ticket = this._latestTicket
    this._startedAt = Date.now()
    this._inFlightCount += 1
    try {
      const reply = await this._probe()
      if (ticket === this._latestTicket) {
        this._apply(reply)
      }
    } finally {
      this._inFlightCount -= 1
    }
  }

  protected _hasStartedRecently(): boolean {
    return this._startedAt !== undefined && Date.now() - this._startedAt < this._minGapMs
  }
}
