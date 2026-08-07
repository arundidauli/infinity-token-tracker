import { useEffect, useMemo, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import gsap from 'gsap'
import {
  AreaChart,
  Area,
  XAxis,
  YAxis,
  Tooltip as ChartTooltip,
  ResponsiveContainer,
  PieChart,
  Pie,
  Cell,
  BarChart,
  Bar,
  LineChart,
  Line,
} from 'recharts'
import {
  TrendingUp,
  Coins,
  Activity,
  Sparkles,
  Cpu,
  Layers,
  ShieldAlert,
  ArrowRight,
  Info,
  DollarSign,
  Monitor,
} from 'lucide-react'

import { CliErrorPanel } from '../components/CliErrorPanel'
import { ActivityHeatmap } from '../components/ActivityHeatmap'
import { EmptyNote } from '../components/EmptyState'
import { ListRow } from '../components/ListRow'
import { SectionSkeleton } from '../components/Skeleton'
import { StaleBanner } from '../components/StaleBanner'
import { motionEnabled } from '../lib/motion'
import { type Polled, usePolled } from '../hooks/usePolled'
import { formatCompact, formatUsd } from '../lib/format'
import { infinity } from '../lib/ipc'
import {
  contiguousDailyWindow,
  dataStartKey,
  formatChartDate,
  localDateKey,
  sliceDailyToPeriod,
  sliceDailyToRange,
} from '../lib/period'
import type {
  ActReportJson,
  CombinedUsage,
  DailyHistoryEntry,
  DateRange,
  MenubarPayload,
  Period,
  Scope,
  YieldJsonReport,
  InsightsReport,
  Insight,
} from '../lib/types'

export { localDateKey } from '../lib/period'

function mean(values: number[]): number {
  return values.length ? values.reduce((sum, value) => sum + value, 0) / values.length : 0
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value))
}

type EfficiencyGrade = 'A+' | 'A' | 'B' | 'C' | 'D' | 'F'

function efficiencyGrade(score: number): EfficiencyGrade {
  if (score >= 93) return 'A+'
  if (score >= 85) return 'A'
  if (score >= 75) return 'B'
  if (score >= 65) return 'C'
  if (score >= 55) return 'D'
  return 'F'
}

function EfficiencyScorecard({ current }: { current: MenubarPayload['current'] }) {
  const oneShot = current.oneShotRate ?? 0.6
  const cacheFrac = clamp(current.cacheHitPercent / 100, 0, 1)
  const retrySpendFraction = current.retryTax.totalUSD / Math.max(current.cost, 1e-9)
  const retryPenalty = clamp(retrySpendFraction * 4, 0, 1)
  const score = 100 * (0.45 * oneShot + 0.30 * cacheFrac + 0.25 * (1 - retryPenalty))
  const grade = efficiencyGrade(score)
  const gradeTone =
    grade === 'A+' || grade === 'A'
      ? 'text-emerald-500 bg-emerald-500/10 border-emerald-500/20'
      : grade === 'D'
        ? 'text-amber-500 bg-amber-500/10 border-amber-500/20'
        : grade === 'F'
          ? 'text-rose-500 bg-rose-500/10 border-rose-500/20'
          : 'text-sky-500 bg-sky-500/10 border-sky-500/20'

  return (
    <div className="bg-neutral-900 border border-neutral-800 rounded-xl p-5 flex flex-col justify-between">
      <div className="flex justify-between items-start mb-4">
        <div>
          <span className="text-xs font-semibold text-neutral-400 uppercase tracking-wider">Efficiency Rating</span>
          <div className="text-2xl font-bold mt-1 text-white">{Math.round(score)} / 100</div>
        </div>
        <div className={`px-3 py-1 text-sm font-bold border rounded-full ${gradeTone}`}>
          Grade {grade}
        </div>
      </div>
      <div className="space-y-3">
        <div>
          <div className="flex justify-between text-xs text-neutral-400 mb-1">
            <span>One-shot Rate</span>
            <span className="font-semibold text-white">{Math.round(oneShot * 100)}%</span>
          </div>
          <div className="w-full bg-neutral-800 rounded-full h-1.5 overflow-hidden">
            <div className="bg-emerald-500 h-1.5 rounded-full" style={{ width: `${oneShot * 100}%` }} />
          </div>
        </div>
        <div>
          <div className="flex justify-between text-xs text-neutral-400 mb-1">
            <span>Cache Hit Rate</span>
            <span className="font-semibold text-white">{Math.round(current.cacheHitPercent)}%</span>
          </div>
          <div className="w-full bg-neutral-800 rounded-full h-1.5 overflow-hidden">
            <div className="bg-indigo-500 h-1.5 rounded-full" style={{ width: `${cacheFrac * 100}%` }} />
          </div>
        </div>
        <div>
          <div className="flex justify-between text-xs text-neutral-400 mb-1">
            <span>Retry Tax</span>
            <span className="font-semibold text-white">{(retrySpendFraction * 100).toFixed(1)}%</span>
          </div>
          <div className="w-full bg-neutral-800 rounded-full h-1.5 overflow-hidden">
            <div className="bg-rose-500 h-1.5 rounded-full" style={{ width: `${retryPenalty * 100}%` }} />
          </div>
        </div>
      </div>
    </div>
  )
}

function CostPerOutcome({ outcome }: { outcome: Polled<YieldJsonReport> }) {
  const report = outcome.data
  let body: React.ReactNode

  if (!report) {
    body = <EmptyNote>{outcome.error ? 'Yield data is unavailable.' : 'Correlating session outcomes…'}</EmptyNote>
  } else if (report.summary.total.sessions === 0 && report.details.length === 0) {
    body = <EmptyNote>No git-correlated outcomes in this period.</EmptyNote>
  } else {
    const commits = report.details.reduce((sum, detail) => sum + detail.commitCount, 0)
    const costPerCommit = commits > 0 ? report.summary.total.costUSD / commits : null
    const productive = report.summary.productive
    const costPerProductiveSession = productive.sessions > 0 ? productive.costUSD / productive.sessions : null
    body = (
      <div className="space-y-4">
        <div className="grid grid-cols-2 gap-4">
          <div className="bg-neutral-900/50 border border-neutral-800 rounded-lg p-3">
            <span className="text-xs text-neutral-400">Cost per Commit</span>
            <div className="text-lg font-semibold mt-1 text-white">{costPerCommit === null ? '—' : formatUsd(costPerCommit)}</div>
          </div>
          <div className="bg-neutral-900/50 border border-neutral-800 rounded-lg p-3">
            <span className="text-xs text-neutral-400">Productive Session Cost</span>
            <div className="text-lg font-semibold mt-1 text-white">{costPerProductiveSession === null ? '—' : formatUsd(costPerProductiveSession)}</div>
          </div>
        </div>
        <div className="text-xs text-neutral-400 flex justify-between items-center border-t border-neutral-800/50 pt-2">
          <span>Productive: {Math.round(productive.costPercent)}%</span>
          <span>Reverted: {Math.round(report.summary.reverted.costPercent)}%</span>
          <span>Abandoned: {Math.round(report.summary.abandoned.costPercent)}%</span>
        </div>
      </div>
    )
  }

  return (
    <div className="bg-neutral-900/50 border border-neutral-800 rounded-xl p-5">
      <div className="flex justify-between items-center mb-4">
        <h3 className="text-sm font-semibold text-white">Cost per Outcome</h3>
        <span className="text-xs bg-neutral-800 text-neutral-400 px-2.5 py-0.5 rounded-full">Git-correlated</span>
      </div>
      {body}
    </div>
  )
}

function RoutingWhatIf({ routing, onNavigate }: {
  routing: MenubarPayload['current']['routingWaste']
  onNavigate?: (section: 'optimize') => void
}) {
  if (routing.totalSavingsUSD <= 0 || !routing.baselineModel) return null
  return (
    <div className="bg-neutral-900/50 border border-neutral-800 rounded-xl p-5 flex flex-col justify-between">
      <div>
        <div className="flex justify-between items-center mb-3">
          <h3 className="text-sm font-semibold text-white">Routing counterfactual</h3>
          <span className="text-xs text-emerald-500 font-semibold bg-emerald-500/10 px-2 py-0.5 rounded-full">Potential Savings</span>
        </div>
        <p className="text-sm text-neutral-300 leading-relaxed">
          Routing to <span className="text-indigo-400 font-semibold">{routing.baselineModel}</span> could reduce spend by ~<span className="text-white font-bold">{formatUsd(routing.totalSavingsUSD)}</span> this period.
        </p>
      </div>
      <button
        className="mt-4 flex items-center justify-center gap-1.5 text-xs text-indigo-400 hover:text-indigo-300 font-medium transition"
        type="button"
        onClick={() => onNavigate?.('optimize')}
      >
        Optimize Routing <ArrowRight className="w-3.5 h-3.5" />
      </button>
    </div>
  )
}

function deriveStats(data: MenubarPayload, now: Date) {
  const daily = data.history.daily
  const todayKey = localDateKey(now)
  const todayEntry = daily.find(day => day.date === todayKey)
  const monthPrefix = todayKey.slice(0, 7)
  const mtdEntries = daily.filter(day => day.date.startsWith(monthPrefix))
  const mtd = mtdEntries.reduce((sum, day) => sum + day.cost, 0)
  const medianDaily = mean(daily.slice(-7).map(day => day.cost))
  const daysInMonth = new Date(now.getFullYear(), now.getMonth() + 1, 0).getDate()
  const projected = mtd + medianDaily * Math.max(0, daysInMonth - now.getDate())
  const prevMonth = new Date(now.getFullYear(), now.getMonth() - 1, 1)
  const prevPrefix = localDateKey(prevMonth).slice(0, 7)
  const priorEntries = daily.filter(day => day.date.startsWith(prevPrefix))
  const priorAverage = mean(priorEntries.map(day => day.cost))
  const currentAverage = mean(mtdEntries.map(day => day.cost))
  const pacePct = priorAverage > 0 ? ((currentAverage - priorAverage) / priorAverage) * 100 : null

  return {
    todayEntry,
    todayCost: todayEntry?.cost ?? 0,
    mtd,
    projected,
    pacePct,
    prevMonthName: prevMonth.toLocaleString('en-US', { month: 'long' }),
  }
}

export function sessionModelKey(project: string, date: string, calls: number, cost: number): string {
  return `${project}|${date}|${calls}|${cost}`
}

function buildModelIndex(data: MenubarPayload): Map<string, string> {
  const index = new Map<string, string>()
  for (const project of data.current.topProjects) {
    for (const session of project.sessionDetails) {
      const dominant = [...session.models].sort((a, b) => b.cost - a.cost)[0]
      if (dominant) index.set(sessionModelKey(project.name, session.date, session.calls, session.cost), dominant.name)
    }
  }
  return index
}

function streakDays(daily: DailyHistoryEntry[], now: Date): number {
  const byDate = new Map(daily.map(day => [day.date, day.cost]))
  let streak = 0
  for (let offset = 0; ; offset++) {
    const date = new Date(now.getFullYear(), now.getMonth(), now.getDate() - offset)
    if ((byDate.get(localDateKey(date)) ?? 0) <= 0) break
    streak++
  }
  return streak
}

function CountUp({ value, animateKey }: { value: number; animateKey: string }) {
  const ref = useRef<HTMLDivElement>(null)
  const keyRef = useRef<string | null>(null)

  useEffect(() => {
    const element = ref.current
    if (!element) return
    const keyChanged = keyRef.current !== animateKey
    keyRef.current = animateKey
    if (!keyChanged || !motionEnabled()) {
      element.textContent = formatUsd(value)
      return
    }
    const counter = { n: 0 }
    const tween = gsap.to(counter, {
      n: value,
      duration: 0.7,
      ease: 'power2.out',
      onUpdate: () => {
        element.textContent = formatUsd(counter.n)
      },
    })
    return () => {
      tween.kill()
    }
  }, [value, animateKey])

  return <div ref={ref} className="text-3xl font-bold tracking-tight text-white" />
}

function topModelsToAggregated(models: MenubarPayload['current']['topModels']): DailyModelBreakdown[] {
  return models.map(m => ({
    name: m.name,
    cost: m.cost,
    savingsUSD: m.savingsUSD,
    calls: m.calls,
    inputTokens: 0,
    outputTokens: 0,
  }))
}

function aggregateModels(daily: DailyHistoryEntry[]): DailyModelBreakdown[] {
  const map = new Map<string, DailyModelBreakdown>()
  for (const day of daily) {
    for (const model of day.topModels) {
      const entry = map.get(model.name) ?? {
        name: model.name,
        cost: 0,
        savingsUSD: 0,
        calls: 0,
        inputTokens: 0,
        outputTokens: 0,
      }
      entry.cost += model.cost
      entry.savingsUSD += model.savingsUSD
      entry.calls += model.calls
      entry.inputTokens += model.inputTokens ?? 0
      entry.outputTokens += model.outputTokens ?? 0
      map.set(model.name, entry)
    }
  }
  return [...map.values()].sort((a, b) => b.cost - a.cost)
}

function ModelsTable({ models }: { models: DailyModelBreakdown[] }) {
  if (!models.length) return <EmptyNote>No model usage in this range yet.</EmptyNote>

  return (
    <div className="overflow-x-auto w-full">
      <table className="w-full text-left text-xs border-collapse">
        <thead>
          <tr className="border-b border-neutral-800 text-neutral-400 font-semibold">
            <th className="py-2.5">Model</th>
            <th className="py-2.5 text-right">Input Tok</th>
            <th className="py-2.5 text-right">Output Tok</th>
            <th className="py-2.5 text-right">Calls</th>
            <th className="py-2.5 text-right">Cost</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-neutral-800/40 text-neutral-300">
          {models.map(model => (
            <tr key={model.name} className="hover:bg-neutral-800/20">
              <td className="py-2.5 font-medium text-white max-w-[180px] truncate">{model.name}</td>
              <td className="py-2.5 text-right font-mono">{formatCompact(model.inputTokens)}</td>
              <td className="py-2.5 text-right font-mono">{formatCompact(model.outputTokens)}</td>
              <td className="py-2.5 text-right">{model.calls.toLocaleString('en-US')}</td>
              <td className="py-2.5 text-right font-mono font-semibold text-indigo-400">{formatUsd(model.cost)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}

function CombinedDevices({ usage }: { usage: CombinedUsage }) {
  return (
    <div className="bg-neutral-900 border border-neutral-800 rounded-xl p-4 mt-4 space-y-2">
      <div className="text-xs text-neutral-400 font-semibold mb-2">
        {usage.combined.reachableCount} of {usage.combined.deviceCount} Devices Connected
      </div>
      <div className="space-y-1.5 max-h-[140px] overflow-y-auto">
        {usage.perDevice.map(device => (
          <div className="flex justify-between items-center text-xs" key={device.id}>
            <span className="text-neutral-300">{device.local ? `${device.name} (Local)` : device.name}</span>
            <span className={device.error ? 'text-rose-500 font-medium' : 'text-white font-mono font-semibold'}>
              {device.error ?? formatUsd(device.cost)}
            </span>
          </div>
        ))}
      </div>
    </div>
  )
}

export function Overview({ period, provider }: { period: Period; provider: string }) {
  const overview = usePolled<MenubarPayload>(() => infinity.getOverview(period, provider), [period, provider])
  return <OverviewContent period={period} provider={provider} overview={overview} />
}

export function OverviewContent({
  period,
  provider = 'all',
  range = null,
  overview,
  onNavigate,
  ready = true,
  scope = 'local',
}: {
  period: Period
  provider?: string
  range?: DateRange | null
  overview: Polled<MenubarPayload>
  onNavigate?: (section: 'optimize' | 'sessions' | 'insights') => void
  ready?: boolean
  scope?: Scope
}) {
  const actReport = usePolled<ActReportJson>(() => infinity.getActReport(), [], { enabled: ready, memoKey: 'overview-act' })
  const yieldReport = usePolled<YieldJsonReport>(() => infinity.getYield(period, provider), [period, provider], { enabled: ready, memoKey: `overview-yield|${period}|${provider}` })
  const insightsReport = usePolled<InsightsReport>(() => range ? infinity.getInsights(period, provider, range) : infinity.getInsights(period, provider), [period, provider, range?.from, range?.to], { enabled: ready })

  const { data, error } = overview
  const modelIndex = useMemo(() => (data ? buildModelIndex(data) : new Map<string, string>()), [data])

  if (!data) {
    if (error) return <CliErrorPanel error={error} subject="your usage" />
    return <SectionSkeleton label="Scanning workspace sessions…" rows={3} chart />
  }

  const now = new Date()
  const rangeActive = !!range
  const combined = scope === 'combined' ? data.combined : undefined
  const heroCost = combined ? combined.combined.cost : data.current.cost
  const heroCalls = combined ? combined.combined.calls : data.current.calls
  const heroSessions = combined ? combined.combined.sessions : data.current.sessions
  const animateKey = `${period}|${provider}|${range?.from ?? ''}|${range?.to ?? ''}|${scope}`
  const stats = deriveStats(data, now)
  const periodDaily = sliceDailyToPeriod(data.history.daily, period, now)

  const defaultChartStart = localDateKey(new Date(now.getFullYear(), now.getMonth(), now.getDate() - 29))
  const chartDaily = rangeActive
    ? contiguousDailyWindow(data.history.daily, range.from, range.to)
    : contiguousDailyWindow(
        data.history.daily,
        periodDaily[0] && periodDaily[0].date < defaultChartStart ? periodDaily[0].date : defaultChartStart,
        localDateKey(now),
      )

  const models =
    provider !== 'all'
      ? topModelsToAggregated(data.current.topModels)
      : aggregateModels(rangeActive ? sliceDailyToRange(data.history.daily, range.from, range.to) : periodDaily)

  const recent14 = data.history.daily.slice(-14)
  const weekNow = mean(recent14.slice(-7).map(day => day.cost))
  const weekPrior = mean(recent14.slice(-14, -7).map(day => day.cost))
  const weeklyPct = weekPrior > 0 ? Math.round(Math.abs(((weekNow - weekPrior) / weekPrior) * 100)) : null
  const weeklyDirection = weekNow >= weekPrior ? 'higher' : 'lower'
  const topModel = data.current.topModels[0]
  const saved = actReport.data?.totals.realizedCostUSD ?? 0
  const applied = saved > 0 ? actReport.data?.totals.measuredActions ?? 0 : 0
  const localSaved = data.current.localModelSavings.totalUSD

  // Gather insights
  const activeInsights = insightsReport.data?.insights ?? []

  // Token calculations
  const totalTokens = data.current.inputTokens + data.current.outputTokens + data.current.cacheReadTokens + data.current.cacheWriteTokens
  const avgTokensPerRequest = Math.round(totalTokens / Math.max(1, heroCalls))

  // Today's tokens and cost
  const todayTokens = stats.todayEntry
    ? (stats.todayEntry.inputTokens + stats.todayEntry.outputTokens + stats.todayEntry.cacheReadTokens + stats.todayEntry.cacheWriteTokens)
    : 0
  const todayCost = stats.todayCost

  // Pie chart data for Cost Breakdown
  const providerChartData = Object.entries(data.current.providers).map(([name, cost]) => ({
    name: name.charAt(0).toUpperCase() + name.slice(1),
    value: cost,
  }))

  const PROVIDER_COLORS = ['#6366f1', '#06b6d4', '#10b981', '#f59e0b', '#ec4899', '#8b5cf6']

  // Recharts data for Timeline Daily Chart
  const dailyChartData = chartDaily.map(d => ({
    date: formatChartDate(d.date),
    cost: d.cost,
    tokens: d.inputTokens + d.outputTokens + d.cacheReadTokens + d.cacheWriteTokens,
    calls: d.calls,
    lead: d.topModels[0]?.name ?? 'None',
  }))

  // Recharts data for Project costs
  const projectChartData = data.current.topProjects.slice(0, 6).map(p => ({
    name: p.name,
    cost: p.cost,
    sessions: p.sessions,
  }))

  return (
    <div className="space-y-6 text-neutral-300">
      {error && <StaleBanner error={error} />}

      {/* KPI Cards */}
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-5 gap-4">
        {/* Today's Cost */}
        <div className="bg-neutral-900 border border-neutral-800 rounded-xl p-4 flex flex-col justify-between shadow-lg">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-neutral-400 uppercase tracking-wider">Today's Cost</span>
            <DollarSign className="w-4 h-4 text-emerald-500" />
          </div>
          <div className="mt-2.5">
            <div className="text-2xl font-bold text-white">{formatUsd(todayCost)}</div>
            <div className="text-xs text-neutral-400 mt-1 flex items-center gap-1">
              <span>Avg: {formatUsd(stats.mtd / Math.max(1, periodDaily.length))}/day</span>
            </div>
          </div>
        </div>

        {/* Today's Tokens */}
        <div className="bg-neutral-900 border border-neutral-800 rounded-xl p-4 flex flex-col justify-between shadow-lg">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-neutral-400 uppercase tracking-wider">Today's Tokens</span>
            <Coins className="w-4 h-4 text-indigo-500" />
          </div>
          <div className="mt-2.5">
            <div className="text-2xl font-bold text-white">{formatCompact(todayTokens)}</div>
            <div className="text-xs text-neutral-400 mt-1">
              Total accumulation
            </div>
          </div>
        </div>

        {/* Requests / Calls */}
        <div className="bg-neutral-900 border border-neutral-800 rounded-xl p-4 flex flex-col justify-between shadow-lg">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-neutral-400 uppercase tracking-wider">Requests</span>
            <Activity className="w-4 h-4 text-sky-500" />
          </div>
          <div className="mt-2.5">
            <div className="text-2xl font-bold text-white">{heroCalls.toLocaleString('en-US')}</div>
            <div className="text-xs text-neutral-400 mt-1">
              {heroSessions.toLocaleString('en-US')} active sessions
            </div>
          </div>
        </div>

        {/* Average Tokens */}
        <div className="bg-neutral-900 border border-neutral-800 rounded-xl p-4 flex flex-col justify-between shadow-lg">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-neutral-400 uppercase tracking-wider">Average Tokens</span>
            <Layers className="w-4 h-4 text-purple-500" />
          </div>
          <div className="mt-2.5">
            <div className="text-2xl font-bold text-white">{formatCompact(avgTokensPerRequest)}</div>
            <div className="text-xs text-neutral-400 mt-1">
              Per request average
            </div>
          </div>
        </div>

        {/* Potential Savings */}
        <div className="bg-neutral-900 border border-neutral-800 rounded-xl p-4 flex flex-col justify-between shadow-lg">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-neutral-400 uppercase tracking-wider">Potential Savings</span>
            <Sparkles className="w-4 h-4 text-amber-500" />
          </div>
          <div className="mt-2.5">
            <div className="text-2xl font-bold text-emerald-400">{formatUsd(data.optimize.savingsUSD)}</div>
            <div className="text-xs text-neutral-400 mt-1 flex items-center gap-1">
              <span>Optimization targets</span>
            </div>
          </div>
        </div>
      </div>

      {/* Main KPI Hero Area with Heatmap */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <div className="bg-neutral-900 border border-neutral-800 rounded-xl p-5 flex flex-col justify-between col-span-2 shadow-lg">
          <div className="flex items-center justify-between mb-4">
            <div>
              <span className="text-xs font-semibold text-neutral-400 uppercase tracking-wider">Period Spend</span>
              <div className="flex items-baseline gap-2 mt-1">
                <CountUp value={heroCost} animateKey={animateKey} />
                <span className="text-xs font-medium text-emerald-500">
                  {streakDays(data.history.daily, now)}-day streak
                </span>
              </div>
            </div>
            {scope === 'combined' ? (
              <span className="text-xs bg-neutral-800 text-neutral-300 px-3 py-1 rounded-full border border-neutral-700">Combined</span>
            ) : (
              <div className="text-right">
                {saved > 0 && (
                  <div className="text-xs text-emerald-400">Fixes saved: <strong className="font-semibold">{formatUsd(saved)}</strong></div>
                )}
                {localSaved > 0 && (
                  <div className="text-xs text-indigo-400">Local saved: <strong className="font-semibold">{formatUsd(localSaved)}</strong></div>
                )}
              </div>
            )}
          </div>
          <div className="border-t border-neutral-800/80 pt-4 flex-1 flex flex-col justify-center">
            <ActivityHeatmap daily={data.history.daily} bare />
          </div>
        </div>

        <EfficiencyScorecard current={data.current} />
      </div>

      {/* Smart Insights & Alerts Section */}
      {activeInsights.length > 0 && (
        <div className="bg-neutral-900/40 border border-neutral-800 rounded-xl p-5 shadow-lg">
          <div className="flex justify-between items-center mb-4">
            <div className="flex items-center gap-2">
              <ShieldAlert className="w-5 h-5 text-amber-500" />
              <h3 className="text-sm font-semibold text-white">Smart Insights</h3>
            </div>
            <button
              onClick={() => onNavigate?.('insights')}
              className="text-xs text-indigo-400 hover:text-indigo-300 font-medium transition"
            >
              See All Insights →
            </button>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
            {activeInsights.slice(0, 3).map(insight => {
              const severityTone =
                insight.severity === 'critical'
                  ? 'border-rose-500/20 bg-rose-500/5 text-rose-300'
                  : insight.severity === 'warning'
                    ? 'border-amber-500/20 bg-amber-500/5 text-amber-300'
                    : 'border-blue-500/20 bg-blue-500/5 text-blue-300'
              return (
                <div key={insight.id} className={`border rounded-lg p-3.5 space-y-1.5 ${severityTone}`}>
                  <div className="flex justify-between items-start">
                    <span className="text-xs font-bold uppercase tracking-wider">{insight.severity}</span>
                    {insight.project && <span className="text-[10px] bg-neutral-800 text-neutral-400 px-1.5 py-0.5 rounded">{insight.project}</span>}
                  </div>
                  <h4 className="text-xs font-bold text-white">{insight.title}</h4>
                  <p className="text-xs leading-relaxed text-neutral-400">{insight.message}</p>
                </div>
              )
            })}
          </div>
        </div>
      )}

      {/* Main Charts & Timeline */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* Timeline Area Chart */}
        <div className="bg-neutral-900 border border-neutral-800 rounded-xl p-5 lg:col-span-2 shadow-lg">
          <div className="flex justify-between items-center mb-4">
            <div>
              <h3 className="text-sm font-semibold text-white">Daily Cost Timeline</h3>
              <p className="text-xs text-neutral-400 mt-0.5">Spend and model workload over the range</p>
            </div>
            <span className="text-xs text-neutral-400 max-w-[180px] truncate text-right">
              {topModel ? `Driver: ${topModel.name}` : 'No workload driver'}
            </span>
          </div>
          <div className="h-64">
            {dailyChartData.length > 0 ? (
              <ResponsiveContainer width="100%" height="100%">
                <AreaChart data={dailyChartData} margin={{ top: 10, right: 10, left: -20, bottom: 0 }}>
                  <defs>
                    <linearGradient id="colorCost" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="5%" stopColor="#6366f1" stopOpacity={0.2}/>
                      <stop offset="95%" stopColor="#6366f1" stopOpacity={0}/>
                    </linearGradient>
                  </defs>
                  <XAxis dataKey="date" stroke="#525252" fontSize={10} tickLine={false} />
                  <YAxis stroke="#525252" fontSize={10} tickLine={false} tickFormatter={v => `$${v}`} />
                  <ChartTooltip
                    content={({ active, payload }) => {
                      if (active && payload && payload.length) {
                        const d = payload[0].payload
                        return (
                          <div className="bg-neutral-950 border border-neutral-800 rounded-lg p-3 shadow-xl text-xs space-y-1">
                            <div className="font-semibold text-neutral-300">{d.date}</div>
                            <div className="text-indigo-400 font-bold text-sm">Cost: {formatUsd(d.cost)}</div>
                            <div className="text-neutral-400">Tokens: {formatCompact(d.tokens)}</div>
                            <div className="text-neutral-400">Requests: {d.calls}</div>
                            <div className="text-[10px] text-neutral-500 italic">Leading: {d.lead}</div>
                          </div>
                        )
                      }
                      return null
                    }}
                  />
                  <Area type="monotone" dataKey="cost" stroke="#6366f1" strokeWidth={2} fillOpacity={1} fill="url(#colorCost)" />
                </AreaChart>
              </ResponsiveContainer>
            ) : (
              <EmptyNote>No timeline statistics recorded yet.</EmptyNote>
            )}
          </div>
        </div>

        {/* Context Growth & Size */}
        <div className="bg-neutral-900 border border-neutral-800 rounded-xl p-5 shadow-lg flex flex-col justify-between">
          <div>
            <h3 className="text-sm font-semibold text-white">Context Size Growth</h3>
            <p className="text-xs text-neutral-400 mt-0.5">Input & cache tokens loaded in runs</p>
          </div>
          <div className="h-44 my-4">
            {dailyChartData.length > 0 ? (
              <ResponsiveContainer width="100%" height="100%">
                <LineChart data={dailyChartData} margin={{ top: 5, right: 5, left: -20, bottom: 0 }}>
                  <XAxis dataKey="date" stroke="#525252" fontSize={8} tickLine={false} hide />
                  <YAxis stroke="#525252" fontSize={8} tickLine={false} tickFormatter={v => formatCompact(v)} />
                  <ChartTooltip
                    content={({ active, payload }) => {
                      if (active && payload && payload.length) {
                        const d = payload[0].payload
                        return (
                          <div className="bg-neutral-950 border border-neutral-800 rounded-lg p-2.5 shadow-xl text-xs">
                            <div className="font-semibold text-neutral-300">{d.date}</div>
                            <div className="text-purple-400 font-bold mt-0.5">Tokens: {formatCompact(d.tokens)}</div>
                          </div>
                        )
                      }
                      return null
                    }}
                  />
                  <Line type="monotone" dataKey="tokens" stroke="#c084fc" strokeWidth={1.5} dot={false} />
                </LineChart>
              </ResponsiveContainer>
            ) : (
              <EmptyNote>No token history recorded.</EmptyNote>
            )}
          </div>
          <div className="text-xs text-neutral-400 border-t border-neutral-800 pt-3">
            Avg Tokens/Call: <span className="text-white font-mono">{formatCompact(avgTokensPerRequest)}</span>
          </div>
        </div>
      </div>

      {/* Second Row Charts & Tables */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* Cost Breakdown Pie Chart */}
        <div className="bg-neutral-900 border border-neutral-800 rounded-xl p-5 shadow-lg flex flex-col justify-between">
          <div>
            <h3 className="text-sm font-semibold text-white">Cost Breakdown</h3>
            <p className="text-xs text-neutral-400 mt-0.5">Expenses categorized by coding environment</p>
          </div>
          <div className="h-44 my-4 flex items-center justify-center">
            {providerChartData.length > 0 ? (
              <ResponsiveContainer width="100%" height="100%">
                <PieChart>
                  <Pie
                    data={providerChartData}
                    cx="50%"
                    cy="50%"
                    innerRadius={50}
                    outerRadius={70}
                    paddingAngle={3}
                    dataKey="value"
                  >
                    {providerChartData.map((entry, index) => (
                      <Cell key={`cell-${index}`} fill={PROVIDER_COLORS[index % PROVIDER_COLORS.length]} />
                    ))}
                  </Pie>
                  <ChartTooltip
                    content={({ active, payload }) => {
                      if (active && payload && payload.length) {
                        const data = payload[0]
                        return (
                          <div className="bg-neutral-950 border border-neutral-800 rounded-lg p-2 shadow-xl text-xs">
                            <span className="font-semibold text-white">{data.name}</span>: {formatUsd(Number(data.value))}
                          </div>
                        )
                      }
                      return null
                    }}
                  />
                </PieChart>
              </ResponsiveContainer>
            ) : (
              <EmptyNote>No provider details loaded.</EmptyNote>
            )}
          </div>
          <div className="space-y-1.5 max-h-[100px] overflow-y-auto border-t border-neutral-800 pt-3">
            {providerChartData.map((item, idx) => (
              <div key={item.name} className="flex justify-between items-center text-xs">
                <div className="flex items-center gap-1.5">
                  <span className="w-2.5 h-2.5 rounded-full" style={{ backgroundColor: PROVIDER_COLORS[idx % PROVIDER_COLORS.length] }} />
                  <span className="text-neutral-400">{item.name}</span>
                </div>
                <span className="text-white font-mono">{formatUsd(item.value)}</span>
              </div>
            ))}
          </div>
        </div>

        {/* Top Projects */}
        <div className="bg-neutral-900 border border-neutral-800 rounded-xl p-5 shadow-lg flex flex-col justify-between">
          <div>
            <h3 className="text-sm font-semibold text-white">Top Projects</h3>
            <p className="text-xs text-neutral-400 mt-0.5">Most active project repositories</p>
          </div>
          <div className="h-44 my-4">
            {projectChartData.length > 0 ? (
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={projectChartData} margin={{ top: 5, right: 5, left: -20, bottom: 0 }}>
                  <XAxis dataKey="name" stroke="#525252" fontSize={8} tickLine={false} />
                  <YAxis stroke="#525252" fontSize={8} tickLine={false} tickFormatter={v => `$${v}`} />
                  <ChartTooltip
                    content={({ active, payload }) => {
                      if (active && payload && payload.length) {
                        const d = payload[0].payload
                        return (
                          <div className="bg-neutral-950 border border-neutral-800 rounded-lg p-2.5 shadow-xl text-xs">
                            <div className="font-semibold text-neutral-300">{d.name}</div>
                            <div className="text-indigo-400 font-bold mt-0.5">Cost: {formatUsd(d.cost)}</div>
                            <div className="text-neutral-500 text-[10px]">{d.sessions} sessions</div>
                          </div>
                        )
                      }
                      return null
                    }}
                  />
                  <Bar dataKey="cost" fill="#6366f1" radius={[4, 4, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            ) : (
              <EmptyNote>No projects recorded.</EmptyNote>
            )}
          </div>
          <div className="text-xs text-neutral-400 border-t border-neutral-800 pt-3">
            Total Projects Active: <span className="text-white font-semibold">{projectChartData.length}</span>
          </div>
        </div>

        {/* Workflow & Rework Files */}
        <div className="bg-neutral-900 border border-neutral-800 rounded-xl p-5 shadow-lg flex flex-col justify-between">
          <div>
            <h3 className="text-sm font-semibold text-white">Rework & Workflow Churn</h3>
            <p className="text-xs text-neutral-400 mt-0.5">File modification metrics across runs</p>
          </div>
          <div className="flex-1 my-4 space-y-4 justify-center flex flex-col">
            {data.current.topReworkedFiles && data.current.topReworkedFiles.length > 0 ? (
              <div className="space-y-2">
                {data.current.topReworkedFiles.slice(0, 3).map((file, idx) => (
                  <div key={file.path} className="text-xs bg-neutral-950 border border-neutral-800 rounded p-2.5 space-y-1">
                    <div className="flex justify-between font-semibold text-white truncate">
                      <span className="truncate max-w-[180px]">{file.path}</span>
                      <span className="text-indigo-400">{file.edits} edits</span>
                    </div>
                    <div className="text-[10px] text-neutral-400">Reworked across {file.sessions} sessions</div>
                  </div>
                ))}
              </div>
            ) : (
              <EmptyNote>No file rework detected yet.</EmptyNote>
            )}
          </div>
          <div className="text-xs text-neutral-400 border-t border-neutral-800 pt-3 flex justify-between">
            <span>Correction count:</span>
            <span className="text-white font-mono">{data.current.workflow?.corrections ?? 0}</span>
          </div>
        </div>
      </div>

      {/* Analytics Lists and Tables */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* Model Metrics Table */}
        <div className="bg-neutral-900 border border-neutral-800 rounded-xl p-5 lg:col-span-2 shadow-lg">
          <div className="flex justify-between items-center mb-4">
            <h3 className="text-sm font-semibold text-white">Models Breakdown</h3>
            <span className="text-xs text-neutral-400">Expenses grouped by provider model</span>
          </div>
          <ModelsTable models={models} />
        </div>

        {/* Live Feed & Recent Requests */}
        <div className="bg-neutral-900 border border-neutral-800 rounded-xl p-5 shadow-lg flex flex-col justify-between">
          <div className="flex justify-between items-center mb-4">
            <h3 className="text-sm font-semibold text-white">Most Expensive Sessions</h3>
            <button
              onClick={() => onNavigate?.('sessions')}
              className="text-xs text-indigo-400 hover:text-indigo-300 font-medium transition"
            >
              See All →
            </button>
          </div>
          <div className="space-y-2 max-h-[300px] overflow-y-auto pr-1">
            {data.current.topSessions.length ? (
              data.current.topSessions.slice(0, 6).map((session, index) => {
                const model = modelIndex.get(sessionModelKey(session.project, session.date, session.calls, session.cost))
                const sub = [formatChartDate(session.date), model, `${session.calls} calls`].filter(Boolean).join(' · ')
                return (
                  <div key={`${session.project}-${session.date}-${index}`} className="flex justify-between items-center bg-neutral-900/50 border border-neutral-800/60 hover:border-neutral-700 p-2.5 rounded-lg transition">
                    <div className="truncate pr-3 space-y-0.5">
                      <div className="text-xs font-semibold text-white truncate">{session.project}</div>
                      <div className="text-[10px] text-neutral-500 truncate">{sub}</div>
                    </div>
                    <span className="text-xs font-mono font-bold text-white shrink-0">{formatUsd(session.cost)}</span>
                  </div>
                )
              })
            ) : (
              <EmptyNote>No recent sessions found.</EmptyNote>
            )}
          </div>
          <div className="text-[10px] text-neutral-500 italic mt-3 border-t border-neutral-800 pt-2 flex justify-between">
            <span>Updates automatically</span>
            <span>Real-time monitor</span>
          </div>
        </div>
      </div>

      {/* Analytics Rollups & Outcomes */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
        <CostPerOutcome outcome={yieldReport} />
        <RoutingWhatIf routing={data.current.routingWaste} onNavigate={onNavigate} />

        {/* Month to Date Pace */}
        {!rangeActive && (
          <div className="bg-neutral-900/50 border border-neutral-800 rounded-xl p-5 flex flex-col justify-between">
            <div>
              <h3 className="text-sm font-semibold text-white">Month Pace</h3>
              <p className="text-xs text-neutral-400 mt-0.5">Comparison against previous month</p>
            </div>
            <div className="space-y-4 my-4">
              <div className="flex justify-between items-baseline">
                <span className="text-xs text-neutral-400">Month to Date</span>
                <span className="text-white font-mono font-bold">{formatUsd(stats.mtd)}</span>
              </div>
              <div className="flex justify-between items-baseline">
                <span className="text-xs text-neutral-400">Projected Total</span>
                <span className="text-white font-mono font-bold">{formatUsd(stats.projected)}</span>
              </div>
              <div className="flex justify-between items-baseline border-t border-neutral-800/80 pt-2 text-xs">
                <span className="text-neutral-400">Pace Rate</span>
                <span className={stats.pacePct === null ? 'text-neutral-500' : stats.pacePct >= 0 ? 'text-rose-400 font-semibold' : 'text-emerald-400 font-semibold'}>
                  {stats.pacePct === null ? 'No baseline' : `${stats.pacePct >= 0 ? '+' : ''}${Math.round(stats.pacePct)}% vs ${stats.prevMonthName}`}
                </span>
              </div>
            </div>
            <div className="text-[10px] text-neutral-500 text-right italic">
              Estimated monthly total
            </div>
          </div>
        )}
      </div>
    </div>
  )
}
