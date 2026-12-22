import { useEffect, useState } from 'react'

import { api } from '#src/renderer/src/api'

export function useIsWindowVisible(): boolean {
  const [isWindowVisible, setIsWindowVisible] = useState(true)

  useEffect(() => {
    const pushState = { isReceived: false }
    const offVisibility = api.onWindowVisibilityChanged((isVisible) => {
      pushState.isReceived = true
      setIsWindowVisible(isVisible)
    })
    void api.isWindowVisible().then((isVisible) => {
      if (!pushState.isReceived) {
        setIsWindowVisible(isVisible)
      }
    })

    return offVisibility
  }, [])

  return isWindowVisible
}
