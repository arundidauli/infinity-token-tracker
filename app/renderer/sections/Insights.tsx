import { CliErrorPanel } from '../components/CliErrorPanel'
import { EmptyNote } from '../components/EmptyState'
import { SectionSkeleton } from '../components/Skeleton'
import { usePolled } from '../hooks/usePolled'
import { formatCompact, formatUsd } from '../lib/format'
import { infinity } from '../lib/ipc'
import type { DateRange, Insight, InsightsReport, Period } from '../lib/types'

export function Insights({
  period,
  provider,
  range = null,
  refreshToken = 0,
  ready = true,
}: {
  period: Period
  provider?: string
  range?: DateRange | null
  refreshToken?: number
  ready?: boolean
}) {
  const report = usePolled<InsightsReport>(
    () => range ? infinity.getInsights(period, provider ?? 'all', range) : infinity.getInsights(period, provider ?? 'all'),
    [period, provider, range?.from, range?.to, refreshToken],
    { enabled: ready, memoKey: `insights|${period}|${provider}|${range?.from ?? ''}-${range?.to ?? ''}` },
  )

  if (!report.data) {
    if (report.error) return <CliErrorPanel error={report.error} subject="insights" />
    return <SectionSkeleton label="Analyzing token usage…" rows={5} />
  }

  const { summary, insights } = report.data
  const severityOrder: Insight['severity'][] = ['critical', 'warning', 'info']
  const ranked = [...insights].sort(
    (a, b) => severityOrder.indexOf(a.severity) - severityOrder.indexOf(b.severity),
  )

  return (
    <>
      <div className="stats">
        <div className="stat">
          <div className="v">{formatCompact(summary.apiCalls)}</div>
          <div className="d">Requests</div>
        </div>
        <div className="stat">
          <div className="v">{formatCompact(summary.sessions)}</div>
          <div className="d">Sessions</div>
        </div>
        <div className="stat">
          <div className="v">{formatUsd(summary.totalCostUSD)}</div>
          <div className="d">Total cost</div>
        </div>
        <div className="stat">
          <div className="v">{formatUsd(summary.potentialSavingsUSD)}</div>
          <div className="d">Potential savings</div>
        </div>
      </div>
      <div className="ins-rows">
        {ranked.length === 0 ? (
          <EmptyNote>No issues found in this period.</EmptyNote>
        ) : (
          ranked.map(insight => <InsightRow key={insight.id} insight={insight} />)
        )}
      </div>
    </>
  )
}

function InsightRow({ insight }: { insight: Insight }) {
  return (
    <div className="ins-row" role="status">
      <div className="ins-head">
        <span className={`ins-sev ins-sev-${insight.severity}`}>
          {insight.severity.charAt(0).toUpperCase() + insight.severity.slice(1)}
        </span>
        <b className="ins-title">{insight.title}</b>
        {insight.project && <span className="ins-meta">{insight.project}</span>}
      </div>
      <p className="ins-msg">{insight.message}</p>
    </div>
  )
}
