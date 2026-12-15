import { Info } from 'lucide-react'
import { type ReactNode, useEffect, useId, useLayoutEffect, useRef, useState } from 'react'

const ARROW_GAP = 8
const VIEWPORT_MARGIN = 12

type PopoverPlacement = {
  arrowLeft: number
  isAbove: boolean
  left: number
  maxHeight: number
  top: number
}

export function InfoPopover(props: { ariaLabel: string; children: ReactNode }): React.JSX.Element {
  const { ariaLabel, children } = props
  const [isOpen, setIsOpen] = useState(false)
  const [placement, setPlacement] = useState<PopoverPlacement>()
  const buttonRef = useRef<HTMLButtonElement>(null)
  const bubbleRef = useRef<HTMLDivElement>(null)
  const bubbleId = useId()

  useLayoutEffect(() => {
    if (!isOpen || buttonRef.current === null || bubbleRef.current === null) {
      return
    }

    setPlacement(
      resolvePlacement({
        bubbleRect: bubbleRef.current.getBoundingClientRect(),
        buttonRect: buttonRef.current.getBoundingClientRect(),
      }),
    )
  }, [isOpen])

  useEffect(() => {
    if (!isOpen) {
      return
    }

    const close = (): void => {
      setIsOpen(false)
    }
    const handlePointerDown = (event: PointerEvent): void => {
      if (!(event.target instanceof Node)) {
        return
      }
      if (buttonRef.current?.contains(event.target) || bubbleRef.current?.contains(event.target)) {
        return
      }

      close()
    }
    const handleKeyDown = (event: KeyboardEvent): void => {
      if (event.key === 'Escape') {
        close()
      }
    }
    const handleScroll = (event: Event): void => {
      if (event.target instanceof Node && bubbleRef.current?.contains(event.target)) {
        return
      }

      close()
    }

    document.addEventListener('pointerdown', handlePointerDown)
    document.addEventListener('keydown', handleKeyDown)
    window.addEventListener('resize', close)
    window.addEventListener('scroll', handleScroll, true)

    return () => {
      document.removeEventListener('pointerdown', handlePointerDown)
      document.removeEventListener('keydown', handleKeyDown)
      window.removeEventListener('resize', close)
      window.removeEventListener('scroll', handleScroll, true)
    }
  }, [isOpen])

  const isAbove = placement?.isAbove ?? false

  return (
    <>
      <button
        ref={buttonRef}
        type="button"
        aria-label={ariaLabel}
        aria-expanded={isOpen}
        aria-controls={getBubbleId({ isOpen })}
        onClick={() => {
          setIsOpen(!isOpen)
        }}
        className="-m-1 shrink-0 p-1 rounded-full text-text/40 hover:text-text/75 cursor-pointer focus:outline-none focus-visible:ring-1 focus-visible:ring-logo-primary"
      >
        <Info size={14} />
      </button>
      {isOpen && (
        <div
          ref={bubbleRef}
          id={bubbleId}
          role="dialog"
          aria-label={ariaLabel}
          className="fixed z-50 flex w-112 flex-col rounded-lg border border-mid-gray/30 bg-background text-xs leading-relaxed text-text/80 shadow-lg"
          style={{ left: placement?.left, maxHeight: placement?.maxHeight, top: placement?.top }}
        >
          <span
            className={`absolute h-2 w-2 -translate-x-1/2 rotate-45 rounded-[2px] border-mid-gray/30 bg-background ${getArrowEdgeClassName({ isAbove })}`}
            style={{ left: placement?.arrowLeft }}
          />
          <div className="overflow-y-auto px-3 py-2.5">{children}</div>
        </div>
      )}
    </>
  )

  function resolvePlacement(params: { bubbleRect: DOMRect; buttonRect: DOMRect }): PopoverPlacement {
    const { bubbleRect, buttonRect } = params
    const left = Math.max(
      VIEWPORT_MARGIN,
      Math.min(buttonRect.left, window.innerWidth - bubbleRect.width - VIEWPORT_MARGIN),
    )
    const arrowLeft = buttonRect.left + buttonRect.width / 2 - left
    const spaceBelow = window.innerHeight - buttonRect.bottom - ARROW_GAP - VIEWPORT_MARGIN
    const spaceAbove = buttonRect.top - ARROW_GAP - VIEWPORT_MARGIN
    const isAbove = bubbleRect.height > spaceBelow && spaceAbove > spaceBelow
    if (isAbove) {
      return {
        arrowLeft,
        isAbove,
        left,
        maxHeight: spaceAbove,
        top: Math.max(VIEWPORT_MARGIN, buttonRect.top - ARROW_GAP - bubbleRect.height),
      }
    }

    return {
      arrowLeft,
      isAbove,
      left,
      maxHeight: spaceBelow,
      top: buttonRect.bottom + ARROW_GAP,
    }
  }

  function getBubbleId(params: { isOpen: boolean }): string | undefined {
    if (params.isOpen) {
      return bubbleId
    }

    return undefined
  }

  function getArrowEdgeClassName(params: { isAbove: boolean }): string {
    if (params.isAbove) {
      return '-bottom-1 border-b border-r'
    }

    return '-top-1 border-l border-t'
  }
}
