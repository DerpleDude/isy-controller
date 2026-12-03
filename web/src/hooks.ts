import { useCallback, useEffect, useRef, useState } from 'react'
import { subscribe } from './api'
import type { IsyEvent } from './types'

/** Calls handler for every live ISY event while the component is mounted. */
export function useIsyEvents(handler: (e: IsyEvent) => void) {
  const ref = useRef(handler)
  ref.current = handler
  useEffect(() => subscribe((e) => ref.current(e)), [])
}

/** Loads data once and exposes reload(); keeps the previous data visible while reloading. */
export function useLoader<T>(load: () => Promise<T>) {
  const [data, setData] = useState<T>()
  const [error, setError] = useState<string>()
  const [loading, setLoading] = useState(true)
  const loadRef = useRef(load)
  loadRef.current = load

  const reload = useCallback(async () => {
    setLoading(true)
    try {
      setData(await loadRef.current())
      setError(undefined)
    } catch (e) {
      setError((e as Error).message)
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    void reload()
  }, [reload])

  return { data, setData, error, loading, reload }
}

/** Returns a function that runs fn at most once per `ms`, trailing. */
export function useDebounced(fn: () => void, ms: number) {
  const timer = useRef<number>(undefined)
  const fnRef = useRef(fn)
  fnRef.current = fn
  useEffect(() => () => window.clearTimeout(timer.current), [])
  return useCallback(() => {
    window.clearTimeout(timer.current)
    timer.current = window.setTimeout(() => fnRef.current(), ms)
  }, [ms])
}

/** Reads a deep-link parameter from the hash, e.g. #/programs?select=000E&edit=1. */
export function hashParam(name: string): string | undefined {
  return new URLSearchParams(window.location.hash.split('?')[1] ?? '').get(name) ?? undefined
}
