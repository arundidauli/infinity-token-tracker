import { recommendModelDefault } from './act/model-defaults.js'
import type { PlanUsage } from './plan-usage.js'
import type { ProjectSummary } from './types.js'

// Rule-based smart insights. Every rule is a pure detector over parsed
// sessions (or injected plan usage); nothing here talks to an AI API.

export type InsightSeverity = 'info' | 'warning' | 'critical'
export type InsightCategory =
  | 'context'
  | 'repetition'
  | 'cost'
  | 'budget'
  | 'efficiency'

export type Insight = {
  id: string
  severity: InsightSeverity
  category: InsightCategory
  title: string
  message: string
  project?: string
  sessionId?: string
  model?: string
  value?: number
}

export type InsightsReport = {
  generated: string
  period: string
  provider: string
  summary: {
    sessions: number
    apiCalls: number
    totalCostUSD: number
    potentialSavingsUSD: number
  }
  insights: Insight[]
}

const LARGE_CONVERSATION_WARNING_TOKENS = 50_000
const LARGE_CONVERSATION_CRITICAL_TOKENS = 100_000
const REPEATED_PROMPT_MIN_OCCURRENCES = 3
const REPEATED_FILE_READ_MIN_OCCURRENCES = 5
const HIGH_CACHE_WRITE_TOKENS = 50_000
const MODEL_RECOMMENDATION_MIN_SAVINGS_PCT = 10
const MODEL_RECOMMENDATION_WARNING_SAVINGS_PCT = 25

// Cap the per-rule flood so one pathological project can't drown the feed.
const MAX_PER_RULE = 3

const READ_TOOL_NAMES = new Set(['read', 'view', 'cat', 'read_file', 'show', 'get_file_contents'])

export type InsightsOptions = {
  label: string
  provider: string
  now?: Date
  planUsages?: PlanUsage[]
}

function sessionTotalTokens(session: { totalInputTokens: number; totalOutputTokens: number; totalCacheReadTokens: number; totalCacheWriteTokens: number }): number {
  return session.totalInputTokens + session.totalOutputTokens + session.totalCacheReadTokens + session.totalCacheWriteTokens
}

function normalizePrompt(raw: string): string {
  return raw.trim().replace(/\s+/g, ' ').toLowerCase()
}

function isReadTool(name: string): boolean {
  const lower = name.toLowerCase()
  if (READ_TOOL_NAMES.has(lower)) return true
  return lower.includes('read')
}

function summarize(value: string, max = 160): string {
  const flat = value.trim().replace(/\s+/g, ' ')
  return flat.length > max ? `${flat.slice(0, max - 1)}…` : flat
}

function conversationInsights(projects: ProjectSummary[]): Insight[] {
  const out: Insight[] = []
  for (const project of projects) {
    for (const session of project.sessions) {
      const total = sessionTotalTokens(session)
      if (total < LARGE_CONVERSATION_WARNING_TOKENS) continue
      const id = `conversation-${session.sessionId}`
      if (total >= LARGE_CONVERSATION_CRITICAL_TOKENS) {
        out.push({
          id,
          severity: 'critical',
          category: 'context',
          title: 'Conversation exceeded 100k tokens',
          message: `${session.project} session hit ${total.toLocaleString("en-US")} tokens — near (or past) a 200k context window. Start a fresh session once a thread grows unwieldy.`,
          project: session.project,
          sessionId: session.sessionId,
          value: total,
        })
      } else {
        out.push({
          id,
          severity: 'warning',
          category: 'context',
          title: 'Large conversation detected',
          message: `${session.project} session consumed ${total.toLocaleString("en-US")} tokens. Long threads re-read accumulated context on every turn.`,
          project: session.project,
          sessionId: session.sessionId,
          value: total,
        })
      }
    }
  }
  return out.sort((a, b) => (b.value ?? 0) - (a.value ?? 0)).slice(0, MAX_PER_RULE)
}

function repeatedPromptInsights(projects: ProjectSummary[]): Insight[] {
  const counts = new Map<string, { count: number; sessions: Set<string>; projects: Set<string>; sample: string }>()
  for (const project of projects) {
    for (const session of project.sessions) {
      for (const turn of session.turns) {
        const key = normalizePrompt(turn.userMessage)
        if (!key) continue
        const entry = counts.get(key) ?? { count: 0, sessions: new Set(), projects: new Set(), sample: turn.userMessage }
        entry.count++
        entry.sessions.add(session.sessionId)
        entry.projects.add(project.project)
        counts.set(key, entry)
      }
    }
  }
  return [...counts.values()]
    .filter(entry => entry.count >= REPEATED_PROMPT_MIN_OCCURRENCES)
    .sort((a, b) => b.count - a.count)
    .slice(0, MAX_PER_RULE)
    .map((entry, index) => ({
      id: `repeated-prompt-${index}`,
      severity: 'warning',
      category: 'repetition',
      title: 'Repeated prompts detected',
      message: `The prompt "${summarize(entry.sample)}" was sent ${entry.count} times across ${entry.sessions.size} session(s) in ${[...entry.projects].slice(0, 3).join(', ') || 'projects'}. Consider capturing the outcome instead of re-asking.`,
      value: entry.count,
    }))
}

function repeatedFileReadInsights(projects: ProjectSummary[]): Insight[] {
  const counts = new Map<string, { count: number; sessions: Set<string>; projects: Set<string> }>()
  for (const project of projects) {
    for (const session of project.sessions) {
      for (const turn of session.turns) {
        for (const call of turn.assistantCalls) {
          for (const group of call.toolSequence ?? []) {
            for (const tool of group) {
              if (!isReadTool(tool.tool) || !tool.file) continue
              const entry = counts.get(tool.file) ?? { count: 0, sessions: new Set(), projects: new Set() }
              entry.count++
              entry.sessions.add(session.sessionId)
              entry.projects.add(project.project)
              counts.set(tool.file, entry)
            }
          }
        }
      }
    }
  }
  return [...counts.entries()]
    .filter(([, entry]) => entry.count >= REPEATED_FILE_READ_MIN_OCCURRENCES)
    .sort((a, b) => b[1].count - a[1].count)
    .slice(0, MAX_PER_RULE)
    .map(([file, entry]) => ({
      id: `repeated-file-read-${file}`,
      severity: 'warning',
      category: 'repetition',
      title: 'Large file repeatedly uploaded',
      message: `${summarize(file, 120)} was read ${entry.count} times across ${entry.sessions.size} session(s). Every read re-injects the file's contents into context — prefer targeted reads or tools that return diffs only.`,
      value: entry.count,
    }))
}

function highContextInsights(projects: ProjectSummary[]): Insight[] {
  const out: Insight[] = []
  for (const project of projects) {
    for (const session of project.sessions) {
      if (session.totalCacheWriteTokens < HIGH_CACHE_WRITE_TOKENS) continue
      out.push({
        id: `high-context-${session.sessionId}`,
        severity: 'warning',
        category: 'context',
        title: 'High context usage',
        message: `${session.project} session wrote ${session.totalCacheWriteTokens.toLocaleString("en-US")} tokens to cache. Heavy context bloat inflates cache-write cost on every new topic.`,
        project: session.project,
        sessionId: session.sessionId,
        value: session.totalCacheWriteTokens,
      })
    }
  }
  return out.sort((a, b) => (b.value ?? 0) - (a.value ?? 0)).slice(0, MAX_PER_RULE)
}

function modelRecommendationInsights(projects: ProjectSummary[], now: Date): Insight[] {
  const recommendations = projects
    .map(project => recommendModelDefault(project, { now }))
    .filter((recommendation): recommendation is NonNullable<typeof recommendation> =>
      recommendation !== null && recommendation.savingsPct >= MODEL_RECOMMENDATION_MIN_SAVINGS_PCT)
    .sort((a, b) => b.savingsPct - a.savingsPct)
    .slice(0, MAX_PER_RULE)

  return recommendations.map(recommendation => {
    const savingsPerEdit = recommendation.currentCostPerEdit - recommendation.candidateCostPerEdit
    return {
      id: `model-recommendation-${recommendation.project}`,
      severity: recommendation.savingsPct >= MODEL_RECOMMENDATION_WARNING_SAVINGS_PCT ? 'warning' : 'info',
      category: 'cost',
      title: 'Expensive model selected',
      message: `${recommendation.project} defaulted to ${recommendation.currentModel} (${recommendation.currentOneShotRate.toFixed(0)}% one-shot, $${recommendation.currentCostPerEdit.toFixed(2)}/edit). ${recommendation.candidateModel} matches one-shot reliability and costs ~${recommendation.savingsPct.toFixed(0)}% less ($${savingsPerEdit.toFixed(2)}/edit).`,
      project: recommendation.project,
      model: recommendation.candidateModel,
      value: savingsPerEdit,
    } as Insight
  })
}

function budgetInsights(planUsages: PlanUsage[]): Insight[] {
  const out: Insight[] = []
  for (const usage of planUsages) {
    const label = `${usage.plan.provider} ${usage.plan.id}`
    if (usage.status === 'over') {
      out.push({
        id: `budget-exceeded-${usage.plan.provider}`,
        severity: 'critical',
        category: 'budget',
        title: 'Budget exceeded',
        message: `${label} has spent $${usage.spentApiEquivalentUsd.toFixed(2)} of $${usage.budgetUsd.toFixed(2)} (${usage.percentUsed.toFixed(0)}%) and projects to $${usage.projectedMonthUsd.toFixed(2)} by reset.`,
        value: usage.percentUsed,
      })
    } else if (usage.status === 'near') {
      out.push({
        id: `budget-near-${usage.plan.provider}`,
        severity: 'warning',
        category: 'budget',
        title: 'Approaching budget',
        message: `${label} is at ${usage.percentUsed.toFixed(0)}% of its $${usage.budgetUsd.toFixed(2)} monthly budget.`,
        value: usage.percentUsed,
      })
    }
  }
  return out
}

export function buildInsights(projects: ProjectSummary[], opts: InsightsOptions): InsightsReport {
  const now = opts.now ?? new Date()
  const insights: Insight[] = [
    ...conversationInsights(projects),
    ...repeatedPromptInsights(projects),
    ...repeatedFileReadInsights(projects),
    ...highContextInsights(projects),
    ...modelRecommendationInsights(projects, now),
    ...budgetInsights(opts.planUsages ?? []),
  ]

  // Cheap savings estimate: per-edit savings from accepted model
  // recommendations, extrapolated over the current model's edit turns.
  const potentialSavingsUSD = projects.reduce((sum, project) => {
    const recommendation = recommendModelDefault(project, { now })
    if (!recommendation || recommendation.savingsPct < MODEL_RECOMMENDATION_MIN_SAVINGS_PCT) return sum
    return sum + (recommendation.currentCostPerEdit - recommendation.candidateCostPerEdit) * recommendation.currentEditTurns
  }, 0)

  const sessions = projects.reduce((sum, project) => sum + project.sessions.length, 0)
  const apiCalls = projects.reduce((sum, project) => sum + project.sessions.reduce((s, session) => s + session.apiCalls, 0), 0)
  const totalCostUSD = projects.reduce((sum, project) => sum + project.totalCostUSD, 0)

  return {
    generated: now.toISOString(),
    period: opts.label,
    provider: opts.provider,
    summary: { sessions, apiCalls, totalCostUSD, potentialSavingsUSD },
    insights,
  }
}

const SEVERITY_LABEL: Record<InsightSeverity, string> = {
  critical: 'CRIT',
  warning: 'WARN',
  info: 'INFO',
}

export function renderText(report: InsightsReport): string {
  const lines: string[] = [
    `Sessions: ${report.summary.sessions}   Calls: ${report.summary.apiCalls}   Cost: $${report.summary.totalCostUSD.toFixed(2)}   Potential savings: $${report.summary.potentialSavingsUSD.toFixed(2)}`,
    '',
  ]
  if (report.insights.length === 0) {
    lines.push('No issues found in this period.')
    return lines.join('\n')
  }
  for (const insight of report.insights) {
    lines.push(`[${SEVERITY_LABEL[insight.severity]}] ${insight.title}`)
    lines.push(`    ${insight.message}`)
  }
  return lines.join('\n')
}
