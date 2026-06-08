'use client'

import { createContext, useContext, useState, useCallback, useEffect } from 'react'

interface CallState {
  isCallActive: boolean
  setCallActive: (active: boolean) => void
  confirmNavigation: (href: string, navigate: () => void) => void
}

const CallStateContext = createContext<CallState>({
  isCallActive: false,
  setCallActive: () => {},
  confirmNavigation: (_href, navigate) => navigate(),
})

export function useCallState() {
  return useContext(CallStateContext)
}

export default function CallStateProvider({ children }: { children: React.ReactNode }) {
  const [isCallActive, setIsCallActive] = useState(false)

  const setCallActive = useCallback((active: boolean) => {
    setIsCallActive(active)
  }, [])

  const confirmNavigation = useCallback(
    (_href: string, navigate: () => void) => {
      if (!isCallActive) {
        navigate()
        return
      }
      const ok = window.confirm(
        'Un appel est en cours. Voulez-vous le terminer et quitter cette page?',
      )
      if (ok) {
        setIsCallActive(false)
        navigate()
      }
    },
    [isCallActive],
  )

  // Block tab close / page refresh during active call
  useEffect(() => {
    if (!isCallActive) return
    function handleBeforeUnload(e: BeforeUnloadEvent) {
      e.preventDefault()
      e.returnValue = ''
    }
    window.addEventListener('beforeunload', handleBeforeUnload)
    return () => window.removeEventListener('beforeunload', handleBeforeUnload)
  }, [isCallActive])

  return (
    <CallStateContext.Provider value={{ isCallActive, setCallActive, confirmNavigation }}>
      {children}
    </CallStateContext.Provider>
  )
}
