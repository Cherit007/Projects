import { getFirebaseAuth } from '../lib/firebase'
import type { AnswerKey, BankQuestion } from './questionBank'

const WORKER_URL = String(import.meta.env.VITE_AI_WORKER_URL || '').replace(/\/+$/, '')
const CACHE_KEY = 'exampulse-ai-explain-v1'
const CACHE_LIMIT = 200

export const isAiExplainConfigured = WORKER_URL.length > 0

export type AiExplanation = { text: string; provider: string; model: string }

const PROVIDER_LABELS: Record<string, string> = {
  grok: 'Grok',
  gemini: 'Gemini',
  groq: 'Groq',
  openrouter: 'OpenRouter',
}

export function providerLabel(provider: string): string {
  return PROVIDER_LABELS[provider] ?? provider
}

function cacheId(q: BankQuestion, choice: AnswerKey | null): string {
  return `${q.id}|${q.answerKey}|${choice ?? '-'}|${q.stem?.length ?? 0}`
}

function readCache(): Record<string, AiExplanation> {
  try {
    const parsed = JSON.parse(localStorage.getItem(CACHE_KEY) || '{}')
    return parsed && typeof parsed === 'object' ? parsed : {}
  } catch {
    return {}
  }
}

export function cachedExplanation(
  q: BankQuestion,
  choice: AnswerKey | null,
): AiExplanation | null {
  return readCache()[cacheId(q, choice)] ?? null
}

function writeCache(id: string, value: AiExplanation) {
  const entries = Object.entries(readCache()).filter(([k]) => k !== id)
  entries.push([id, value])
  try {
    localStorage.setItem(
      CACHE_KEY,
      JSON.stringify(Object.fromEntries(entries.slice(-CACHE_LIMIT))),
    )
  } catch {
    /* storage full: skip caching */
  }
}

export async function explainQuestion(
  q: BankQuestion,
  choice: AnswerKey | null,
): Promise<AiExplanation> {
  const hit = cachedExplanation(q, choice)
  if (hit) return hit
  const user = getFirebaseAuth()?.currentUser
  if (!user) throw new Error('Sign in to use AI explanations.')
  const token = await user.getIdToken()
  let res: Response
  try {
    res = await fetch(`${WORKER_URL}/explain`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${token}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        stem: q.stem?.slice(0, 3000),
        options: Object.fromEntries(
          Object.entries(q.options ?? {}).map(([k, v]) => [k, v?.slice(0, 500)]),
        ),
        answerKey: q.answerKey,
        choice,
        explanation: q.explanation?.slice(0, 1500),
      }),
      signal: AbortSignal.timeout(75_000),
    })
  } catch {
    throw new Error('Could not reach the AI service. Check your connection.')
  }
  const body = (await res.json().catch(() => ({}))) as Partial<AiExplanation> & {
    error?: string
  }
  if (!res.ok || !body.text) {
    throw new Error(body.error || 'AI explanation failed. Try again.')
  }
  const result = {
    text: body.text,
    provider: body.provider || '',
    model: body.model || '',
  }
  writeCache(cacheId(q, choice), result)
  return result
}
