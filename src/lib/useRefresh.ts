import { useEffect, useState } from 'react'

/** Bumps a counter every 30s and whenever the app returns to the foreground. */
export function useRefresh(intervalMs = 30_000) {
  const [tick, setTick] = useState(0)
  useEffect(() => {
    const bump = () => setTick((value) => value + 1)
    const onVisibility = () => { if (document.visibilityState === 'visible') bump() }
    const timer = window.setInterval(bump, intervalMs)
    window.addEventListener('focus', bump)
    document.addEventListener('visibilitychange', onVisibility)
    return () => {
      window.clearInterval(timer)
      window.removeEventListener('focus', bump)
      document.removeEventListener('visibilitychange', onVisibility)
    }
  }, [intervalMs])
  return tick
}
