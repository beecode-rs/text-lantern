const NEVER_UNLOAD_MINUTES = 0
const SELECTABLE_MINUTES: readonly number[] = [5, 10, 30, NEVER_UNLOAD_MINUTES]

export const voiceIdleUnloadUtil = Object.freeze({
  isSelectable(minutes: unknown): minutes is number {
    return typeof minutes === 'number' && SELECTABLE_MINUTES.includes(minutes)
  },
  neverMinutes: NEVER_UNLOAD_MINUTES,
  selectableMinutes: SELECTABLE_MINUTES,
})
