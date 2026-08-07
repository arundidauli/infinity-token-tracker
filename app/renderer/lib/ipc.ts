import type { CliError, InfinityTokenTrackerBridge } from './types'

// The preload script (app/electron/preload.ts) exposes `window.infinity` as the
// typed InfinityTokenTrackerBridge (methods resolve to CLI JSON or reject with a plain
// CliError).
declare global {
  interface Window {
    infinity: InfinityTokenTrackerBridge
  }
}

/** The typed bridge. Import this instead of touching `window` directly. */
export const infinity: InfinityTokenTrackerBridge = window.infinity

/** Coerce anything thrown across the IPC boundary into a CliError shape. */
export function normalizeCliError(err: unknown): CliError {
  if (err && typeof err === 'object' && 'kind' in err && typeof (err as CliError).kind === 'string') {
    const e = err as CliError
    return { kind: e.kind, message: e.message ?? 'infinity CLI error' }
  }
  const message = err instanceof Error ? err.message : String(err)
  return { kind: 'nonzero', message }
}
