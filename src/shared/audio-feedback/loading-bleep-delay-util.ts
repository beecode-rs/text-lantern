export const loadingBleepDelayUtil = Object.freeze({
  clampDelayMs(delayMs: number): number {
    return Math.min(this.maxMs, Math.max(this.minMs, Math.round(delayMs)))
  },
  maxMs: 5000,
  minMs: 0,
  stepMs: 100,
})
