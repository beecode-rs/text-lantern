import { useEffect, useRef, useState } from 'react'

import { DebouncedCommit } from '#src/renderer/src/lib/debounced-commit'

const COMMIT_DELAY_MS = 250

export function Slider({
  value,
  min,
  max,
  step,
  onChange,
  format,
  disabled,
}: {
  value: number
  min: number
  max: number
  step: number
  onChange: (v: number) => void
  format?: (v: number) => string
  disabled?: boolean
}): React.JSX.Element {
  const [draft, setDraft] = useState<number>()
  const onChangeRef = useRef(onChange)
  onChangeRef.current = onChange
  const [debouncedCommit] = useState(() => {
    return new DebouncedCommit<number>({
      commit: (next) => {
        onChangeRef.current(next)
      },
      delayMs: COMMIT_DELAY_MS,
      ownerValue: value,
    })
  })
  const shownValue = draft ?? value
  const display = formatValue({ format, value: shownValue })
  const containerClassName = getContainerClassName({ isDisabled: disabled })

  useEffect(() => {
    debouncedCommit.syncOwnerValue(value)
    if (!debouncedCommit.hasPending()) {
      setDraft(undefined)
    }
  }, [value])

  useEffect(() => {
    return () => {
      debouncedCommit.flush()
    }
  }, [])

  return (
    <div className={containerClassName}>
      <input
        type="range"
        min={min}
        max={max}
        step={step}
        value={shownValue}
        disabled={disabled}
        onChange={(e) => {
          const next = Number(e.target.value)
          setDraft(next)
          debouncedCommit.schedule(next)
        }}
        onPointerUp={() => {
          debouncedCommit.flush()
        }}
        onPointerCancel={() => {
          debouncedCommit.flush()
        }}
        onBlur={() => {
          debouncedCommit.flush()
        }}
        className="accent-logo-primary w-44 disabled:cursor-not-allowed"
      />
      <span className="text-xs tabular-nums w-14 text-right text-text/70">{display}</span>
    </div>
  )

  function getContainerClassName(params: { isDisabled?: boolean }): string {
    if (params.isDisabled) {
      return 'flex items-center gap-3 opacity-50'
    }

    return 'flex items-center gap-3'
  }

  function formatValue(params: { value: number; format?: (v: number) => string }): string {
    if (params.format) {
      return params.format(params.value)
    }

    return String(params.value)
  }
}
