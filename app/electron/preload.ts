import { contextBridge, ipcRenderer } from 'electron'

// Handlers resolve with { ok, value } | { ok, error } so the structured error
// `kind` survives the contextBridge boundary. `import type` is erased at build,
// so this shares main.ts's declaration without pulling its runtime in.
import type { Envelope } from './main'

type DateRange = { from: string; to: string }
type PriceRates = { input?: number; output?: number; cacheRead?: number; cacheCreation?: number }

async function invoke<T>(channel: string, ...args: unknown[]): Promise<T> {
  const res = (await ipcRenderer.invoke(channel, ...args)) as Envelope<T>
  if (res.ok) return res.value
  // Reject with a plain object so `kind` is preserved (Error subclasses lose
  // custom fields when cloned across worlds).
  return Promise.reject(res.error)
}

// Shape matches InfinityTokenTrackerBridge (app/renderer/lib/types.ts); typing is enforced
// renderer-side where `window.infinity` is declared as InfinityTokenTrackerBridge.
const bridge = {
  getQuota: (force?: boolean) => invoke('infinity:getQuota', force),
  getOverview: (period: string, provider: string, range?: DateRange, configSource?: string | null, background?: boolean, scope?: string) => invoke('infinity:getOverview', period, provider, range, configSource, background, scope),
  getPlans: (period: string) => invoke('infinity:getPlans', period),
  getActReport: () => invoke('infinity:getActReport'),
  getModels: (period: string, provider: string, byTask: boolean, range?: DateRange) => invoke('infinity:getModels', period, provider, byTask, range),
  getSessions: (period: string, provider: string, range?: DateRange) => invoke('infinity:getSessions', period, provider, range),
  getCompareModels: (period: string, provider: string) => invoke('infinity:getCompareModels', period, provider),
  getCompare: (period: string, provider: string, modelA: string, modelB: string) => invoke('infinity:getCompare', period, provider, modelA, modelB),
  getYield: (period: string, provider: string, range?: DateRange) => invoke('infinity:getYield', period, provider, range),
  getSpendFlow: (period: string, provider: string, range?: DateRange) => invoke('infinity:getSpendFlow', period, provider, range),
  getOptimizeReport: (period: string, provider: string, range?: DateRange) => invoke('infinity:getOptimizeReport', period, provider, range),
  getInsights: (period: string, provider: string, range?: DateRange) => invoke('infinity:getInsights', period, provider, range),
  getDevices: (period: string) => invoke('infinity:getDevices', period),
  getDevicesScan: () => invoke('infinity:getDevicesScan'),
  getShareStatus: () => invoke('infinity:getShareStatus'),
  getIdentity: () => invoke('infinity:getIdentity'),
  getAliases: () => invoke('infinity:getAliases'),
  getProxyPaths: () => invoke('infinity:getProxyPaths'),
  getAudit: (period: string, provider: string, range?: DateRange) => invoke('infinity:getAudit', period, provider, range),
  getPriceOverrides: () => invoke('infinity:getPriceOverrides'),
  setPriceOverride: (model: string, rates: PriceRates) => invoke('infinity:setPriceOverride', model, rates),
  removePriceOverride: (model: string) => invoke('infinity:removePriceOverride', model),
  setCurrency: (code: string) => invoke('infinity:setCurrency', code),
  resetCurrency: () => invoke('infinity:resetCurrency'),
  addAlias: (from: string, to: string) => invoke('infinity:addAlias', from, to),
  removeAlias: (from: string) => invoke('infinity:removeAlias', from),
  removeDevice: (name: string) => invoke('infinity:removeDevice', name),
  setPlan: (id: string, provider: string) => invoke('infinity:setPlan', id, provider),
  resetPlan: (provider: string) => invoke('infinity:resetPlan', provider),
  exportData: (format: string, provider: string, outPath: string) => invoke('infinity:exportData', format, provider, outPath),
  chooseDirectory: () => invoke('infinity:chooseDirectory'),
  cliStatus: () => invoke('infinity:cliStatus'),
  telemetryStatus: () => invoke('infinity:telemetryStatus'),
  setTelemetryEnabled: (enabled: boolean) => invoke('infinity:telemetrySetEnabled', enabled),
  completeOnboarding: (enabled: boolean) => invoke('infinity:telemetryOnboarded', enabled),
  telemetryTrack: (name: string, props?: Record<string, unknown>) => invoke('infinity:telemetryTrack', name, props),
  openExternal: (url: string) => ipcRenderer.invoke('open-external', url),
  // Cold-start scan progress (main → renderer). Returns an unsubscribe fn.
  onProgress: (cb: (event: unknown) => void) => {
    const listener = (_e: unknown, event: unknown) => cb(event)
    ipcRenderer.on('infinity:progress', listener)
    return () => { ipcRenderer.removeListener('infinity:progress', listener) }
  },
  // Update availability: a one-shot read plus a push for the launch + 24h checks.
  getUpdateStatus: () => invoke('infinity:getUpdateStatus'),
  onUpdateStatus: (cb: (status: unknown) => void) => {
    const listener = (_e: unknown, status: unknown) => cb(status)
    ipcRenderer.on('infinity:update', listener)
    return () => { ipcRenderer.removeListener('infinity:update', listener) }
  },
  platform: process.platform,
  arch: process.arch,
}

contextBridge.exposeInMainWorld('infinity', bridge)
