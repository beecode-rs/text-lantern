import type { ReactNode } from 'react'

export function Row({
  title,
  description,
  children,
  isStacked,
  titleAccessory,
}: {
  title?: string
  description?: string
  children: ReactNode
  isStacked?: boolean
  titleAccessory?: ReactNode
}): React.JSX.Element {
  if (isStacked) {
    return (
      <div className="px-4 py-3">
        {(title ?? titleAccessory) && (
          <div className="flex items-center gap-1.5 text-sm font-medium mb-2">
            {title && <span>{title}</span>}
            {titleAccessory}
          </div>
        )}
        {description && <div className="text-xs text-text/55 mb-2">{description}</div>}
        {children}
      </div>
    )
  }

  return (
    <div className="flex items-center justify-between gap-4 px-4 py-3">
      <div className="min-w-0">
        {(title ?? titleAccessory) && (
          <div className="flex items-center gap-1.5 text-sm font-medium">
            {title && <span className="min-w-0 truncate">{title}</span>}
            {titleAccessory}
          </div>
        )}
        {description && <div className="text-xs text-text/55 mt-0.5">{description}</div>}
      </div>
      <div className="shrink-0">{children}</div>
    </div>
  )
}
