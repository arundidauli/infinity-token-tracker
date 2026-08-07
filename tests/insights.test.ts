import { describe, expect, it } from 'vitest'

import { buildInsights } from '../src/insights.js'
import type { PlanUsage } from '../src/plan-usage.js'
import type { ClassifiedTurn, ParsedApiCall, ProjectSummary, SessionSummary, TaskCategory, ToolCall } from '../src/types.js'

function call(opts: { toolSequence?: ToolCall[][]; model?: string; costUSD?: number } = {}): ParsedApiCall {
  return {
    provider: 'claude',
    model: opts.model ?? 'claude-sonnet-4-5',
    usage: {
      inputTokens: 0, outputTokens: 0, cacheCreationInputTokens: 0,
      cacheReadInputTokens: 0, cachedInputTokens: 0, reasoningTokens: 0, webSearchRequests: 0,
    },
    costUSD: opts.costUSD ?? 0,
    tools: [],
    mcpTools: [],
    skills: [],
    subagentTypes: [],
    hasAgentSpawn: false,
    hasPlanMode: false,
    speed: 'standard',
    timestamp: '2026-05-05T00:00:00.000Z',
    bashCommands: [],
    deduplicationKey: 'k',
    ...(opts.toolSequence ? { toolSequence: opts.toolSequence } : {}),
  }
}

function turn(userMessage: string, calls: ParsedApiCall[], sessionId = 's1'): ClassifiedTurn {
  return {
    userMessage,
    assistantCalls: calls,
    timestamp: '2026-05-05T00:00:00.000Z',
    sessionId,
    category: 'coding',
    retries: 0,
    hasEdits: false,
  }
}

function session(
  sessionId: string,
  turns: ClassifiedTurn[],
  tokens: Partial<Pick<SessionSummary, 'totalInputTokens' | 'totalOutputTokens' | 'totalCacheReadTokens' | 'totalCacheWriteTokens'>> = {},
): SessionSummary {
  return {
    sessionId,
    project: 'app',
    firstTimestamp: '2026-05-05T00:00:00.000Z',
    lastTimestamp: '2026-05-05T01:00:00.000Z',
    totalCostUSD: 0, totalInputTokens: 0, totalOutputTokens: 0, totalReasoningTokens: 0,
    totalCacheReadTokens: 0, totalCacheWriteTokens: 0, totalSavingsUSD: 0,
    apiCalls: turns.reduce((s, t) => s + t.assistantCalls.length, 0),
    turns,
    modelBreakdown: {}, toolBreakdown: {}, mcpBreakdown: {}, bashBreakdown: {},
    categoryBreakdown: {} as SessionSummary['categoryBreakdown'],
    skillBreakdown: {}, subagentBreakdown: {},
    ...tokens,
  }
}

function project(sessions: SessionSummary[]): ProjectSummary {
  return {
    project: 'app', projectPath: '/home/u/app', sessions,
    totalCostUSD: 0, totalSavingsUSD: 0, totalApiCalls: 0, totalProxiedCostUSD: 0,
  }
}

const opts = {
  label: '30days',
  provider: 'all',
  now: new Date('2026-05-06T00:00:00.000Z'),
}

function planUsage(status: PlanUsage['status'], percentUsed: number): PlanUsage {
  return {
    plan: { id: 'claude-pro', monthlyUsd: 20, provider: 'claude', setAt: '2026-01-01T00:00:00.000Z' },
    periodStart: new Date('2026-05-01'),
    periodEnd: new Date('2026-06-01'),
    spentApiEquivalentUsd: (20 * percentUsed) / 100,
    budgetUsd: 20,
    percentUsed,
    status,
    projectedMonthUsd: 30,
    daysUntilReset: 10,
  }
}

describe('conversation insights', () => {
  it('flags a session over 100k tokens as critical', () => {
    const p = project([session('s-big', [turn('hi', [call()])], { totalInputTokens: 120_000 })])
    const report = buildInsights([p], opts)
    const insight = report.insights.find(i => i.title === 'Conversation exceeded 100k tokens')
    expect(insight).toBeDefined()
    expect(insight!.severity).toBe('critical')
  })

  it('flags a session between 50k and 100k tokens as warning', () => {
    const p = project([session('s-mid', [turn('hi', [call()])], { totalInputTokens: 60_000 })])
    const report = buildInsights([p], opts)
    expect(report.insights.some(i => i.title === 'Large conversation detected' && i.severity === 'warning')).toBe(true)
  })

  it('ignores small conversations', () => {
    const p = project([session('s-small', [turn('hi', [call()])], { totalInputTokens: 1_000 })])
    const report = buildInsights([p], opts)
    expect(report.insights.some(i => i.title === 'Large conversation detected')).toBe(false)
  })
})

describe('repeated prompt insights', () => {
  it('flags the same prompt sent three times', () => {
    const repeats = Array.from({ length: 3 }, () => session('s', [turn('Fix the build', [call()])]))
    const report = buildInsights([project(repeats)], opts)
    const insight = report.insights.find(i => i.title === 'Repeated prompts detected')
    expect(insight).toBeDefined()
    expect(insight!.value).toBe(3)
  })

  it('ignores a prompt sent once', () => {
    const p = project([session('s', [turn('One-off question', [call()])])])
    const report = buildInsights([p], opts)
    expect(report.insights.some(i => i.title === 'Repeated prompts detected')).toBe(false)
  })
})

describe('repeated file read insights', () => {
  it('flags a file read more than five times', () => {
    const read = (): ToolCall[] => [{ tool: 'Read', file: 'src/huge.ts' }]
    const turns = Array.from({ length: 6 }, () => turn('continue', [call({ toolSequence: [read()] })], 's'))
    const report = buildInsights([project([session('s', turns)])], opts)
    const insight = report.insights.find(i => i.title === 'Large file repeatedly uploaded')
    expect(insight).toBeDefined()
    expect(insight!.value).toBe(6)
  })

  it('ignores edits to a file (not reads)', () => {
    const write = (): ToolCall[] => [{ tool: 'Write', file: 'src/code.ts' }]
    const turns = Array.from({ length: 10 }, () => turn('write more', [call({ toolSequence: [write()] })], 's'))
    const report = buildInsights([project([session('s', turns)])], opts)
    expect(report.insights.some(i => i.title === 'Large file repeatedly uploaded')).toBe(false)
  })
})

describe('high context insights', () => {
  it('flags heavy cache writes', () => {
    const p = project([session('s', [turn('hi', [call()])], { totalCacheWriteTokens: 60_000 })])
    const report = buildInsights([p], opts)
    const insight = report.insights.find(i => i.title === 'High context usage')
    expect(insight).toBeDefined()
    expect(insight!.value).toBe(60_000)
  })
})

describe('budget insights', () => {
  it('raises a critical insight when a plan is over budget', () => {
    const report = buildInsights([], { ...opts, planUsages: [planUsage('over', 105)] })
    const insight = report.insights.find(i => i.title === 'Budget exceeded')
    expect(insight).toBeDefined()
    expect(insight!.severity).toBe('critical')
  })

  it('raises a warning when a plan is near budget', () => {
    const report = buildInsights([], { ...opts, planUsages: [planUsage('near', 85)] })
    const insight = report.insights.find(i => i.title === 'Approaching budget')
    expect(insight).toBeDefined()
    expect(insight!.severity).toBe('warning')
  })

  it('adds nothing for an under-budget plan', () => {
    const report = buildInsights([], { ...opts, planUsages: [planUsage('under', 40)] })
    expect(report.insights.some(i => i.category === 'budget')).toBe(false)
  })
})

describe('summary', () => {
  it('tallies sessions and calls across projects', () => {
    const p = project([
      session('s1', [turn('a', [call(), call()])]),
      session('s2', [turn('b', [call()])]),
    ])
    const report = buildInsights([p], opts)
    expect(report.summary.sessions).toBe(2)
    expect(report.summary.apiCalls).toBe(3)
  })
})
