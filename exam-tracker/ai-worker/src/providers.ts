/**
 * AI provider chain: try each configured provider in order and move to the
 * next one when a provider is rate-limited, out of credit, or unavailable.
 */

export type ProviderId = 'grok' | 'gemini' | 'groq' | 'openrouter'

export type ProviderEnv = {
  XAI_API_KEY?: string
  GEMINI_API_KEY?: string
  GROQ_API_KEY?: string
  OPENROUTER_API_KEY?: string
  GROK_MODEL?: string
  GEMINI_MODEL?: string
  GROQ_MODEL?: string
  OPENROUTER_MODEL?: string
  /** Comma-separated order, e.g. "grok,gemini,groq,openrouter". */
  AI_PROVIDER_ORDER?: string
  AI_TIMEOUT_MS?: string
}

export type AiPrompt = { system: string; user: string }

export type AiResult = {
  text: string
  provider: ProviderId
  model: string
}

type Provider = {
  id: ProviderId
  model: string
  request: (prompt: AiPrompt) => { url: string; init: RequestInit }
  parse: (body: unknown) => string
}

const DEFAULT_ORDER: ProviderId[] = ['grok', 'gemini', 'groq', 'openrouter']

const MINUTE = 60_000
/** Per-isolate memory of providers that recently failed. */
const cooldownUntil = new Map<ProviderId, number>()

export function resetCooldowns() {
  cooldownUntil.clear()
}

type Json = Record<string, unknown>
const obj = (v: unknown): Json => (v && typeof v === 'object' ? (v as Json) : {})
const arr = (v: unknown): unknown[] => (Array.isArray(v) ? v : [])
const str = (v: unknown): string => (typeof v === 'string' ? v : '')

function post(headers: Record<string, string>, body: unknown): RequestInit {
  return {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...headers },
    body: JSON.stringify(body),
  }
}

function chatProvider(
  id: ProviderId,
  url: string,
  key: string,
  model: string,
): Provider {
  return {
    id,
    model,
    request: (p) => ({
      url,
      init: post(
        { Authorization: `Bearer ${key}` },
        {
          model,
          messages: [
            { role: 'system', content: p.system },
            { role: 'user', content: p.user },
          ],
          // Reasoning tokens share this budget on these providers.
          max_tokens: 3000,
        },
      ),
    }),
    parse: (body) => str(obj(obj(arr(obj(body).choices)[0]).message).content),
  }
}

function buildProvider(id: ProviderId, env: ProviderEnv): Provider | null {
  switch (id) {
    case 'grok': {
      const key = env.XAI_API_KEY
      if (!key) return null
      const model = env.GROK_MODEL || 'grok-4.7'
      return {
        id,
        model,
        request: (p) => ({
          url: 'https://api.grok.com/v1/responses',
          init: post(
            { Authorization: `Bearer ${key}` },
            {
              model,
              instructions: p.system,
              input: p.user,
              max_output_tokens: 1200,
              store: false,
            },
          ),
        }),
        parse: (body) =>
          arr(obj(body).output)
            .filter((item) => obj(item).type === 'message')
            .flatMap((item) => arr(obj(item).content))
            .filter((part) => obj(part).type === 'output_text')
            .map((part) => str(obj(part).text))
            .join(''),
      }
    }
    case 'gemini': {
      const key = env.GEMINI_API_KEY
      if (!key) return null
      const model = env.GEMINI_MODEL || 'gemini-3.5-flash-lite'
      return {
        id,
        model,
        request: (p) => ({
          url: `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`,
          init: post(
            { 'x-goog-api-key': key },
            {
              systemInstruction: { parts: [{ text: p.system }] },
              contents: [{ role: 'user', parts: [{ text: p.user }] }],
              generationConfig: { maxOutputTokens: 3000 },
            },
          ),
        }),
        parse: (body) =>
          arr(obj(obj(arr(obj(body).candidates)[0]).content).parts)
            .filter((part) => obj(part).thought !== true)
            .map((part) => str(obj(part).text))
            .join(''),
      }
    }
    case 'groq':
      return env.GROQ_API_KEY
        ? chatProvider(
            id,
            'https://api.groq.com/openai/v1/chat/completions',
            env.GROQ_API_KEY,
            env.GROQ_MODEL || 'openai/gpt-oss-120b',
          )
        : null
    case 'openrouter':
      return env.OPENROUTER_API_KEY
        ? chatProvider(
            id,
            'https://openrouter.ai/api/v1/chat/completions',
            env.OPENROUTER_API_KEY,
            env.OPENROUTER_MODEL || 'openrouter/free',
          )
        : null
  }
}

export function providerChain(env: ProviderEnv): Provider[] {
  const requested = (env.AI_PROVIDER_ORDER || '')
    .split(',')
    .map((s) => s.trim().toLowerCase())
    .filter((s): s is ProviderId => (DEFAULT_ORDER as string[]).includes(s))
  const order = [...new Set(requested.length ? requested : DEFAULT_ORDER)]
  return order
    .map((id) => buildProvider(id, env))
    .filter((p): p is Provider => p !== null)
}

function cooldownMs(status: number, retryAfter: string | null): number {
  const seconds = Number(retryAfter)
  if (retryAfter && Number.isFinite(seconds) && seconds > 0) {
    return Math.min(seconds * 1000, 60 * MINUTE)
  }
  if (status === 429) return MINUTE
  // Out of credit, bad key, blocked account, or unknown model.
  if ([401, 402, 403, 404].includes(status)) return 15 * MINUTE
  if (status >= 500) return 30_000
  return 0
}

export class AllProvidersFailed extends Error {
  failures: Array<{ provider: ProviderId; reason: string }>
  constructor(failures: Array<{ provider: ProviderId; reason: string }>) {
    super('All AI providers failed')
    this.failures = failures
  }
}

export async function generateWithFallback(
  env: ProviderEnv,
  prompt: AiPrompt,
  fetchImpl: typeof fetch = fetch,
): Promise<AiResult> {
  const chain = providerChain(env)
  const timeoutMs = Number(env.AI_TIMEOUT_MS) || 25_000
  const deadline = Date.now() + 60_000
  const failures: Array<{ provider: ProviderId; reason: string }> = []

  for (const provider of chain) {
    if ((cooldownUntil.get(provider.id) ?? 0) > Date.now()) {
      failures.push({ provider: provider.id, reason: 'cooling down' })
      continue
    }
    const remaining = deadline - Date.now()
    if (remaining <= 0) {
      failures.push({ provider: provider.id, reason: 'out of time' })
      continue
    }
    const { url, init } = provider.request(prompt)
    try {
      const res = await fetchImpl(url, {
        ...init,
        signal: AbortSignal.timeout(Math.min(timeoutMs, remaining)),
      })
      if (!res.ok) {
        const wait = cooldownMs(res.status, res.headers.get('retry-after'))
        if (wait) cooldownUntil.set(provider.id, Date.now() + wait)
        await res.body?.cancel()
        failures.push({ provider: provider.id, reason: `HTTP ${res.status}` })
        continue
      }
      const text = provider.parse(await res.json()).trim()
      if (!text) {
        failures.push({ provider: provider.id, reason: 'empty response' })
        continue
      }
      cooldownUntil.delete(provider.id)
      return { text, provider: provider.id, model: provider.model }
    } catch (e) {
      cooldownUntil.set(provider.id, Date.now() + 30_000)
      const name = e instanceof Error ? e.name : 'error'
      failures.push({ provider: provider.id, reason: name })
    }
  }
  throw new AllProvidersFailed(failures)
}
