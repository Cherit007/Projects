import assert from 'node:assert/strict'
import { beforeEach, test } from 'node:test'
import { handleRequest, type Env } from '../src/handler.ts'
import {
  AllProvidersFailed,
  generateWithFallback,
  providerChain,
  resetCooldowns,
} from '../src/providers.ts'

const prompt = { system: 's', user: 'u' }
const keys = { XAI_API_KEY: 'x', GEMINI_API_KEY: 'g', GROQ_API_KEY: 'q' }

const ok: Record<string, unknown> = {
  'api.grok.com': {
    output: [
      { type: 'reasoning', summary: [] },
      { type: 'message', content: [{ type: 'output_text', text: 'from grok' }] },
    ],
  },
  'generativelanguage.googleapis.com': {
    candidates: [
      { content: { parts: [{ text: 'hidden', thought: true }, { text: 'from gemini' }] } },
    ],
  },
  'api.groq.com': { choices: [{ message: { content: 'from groq' } }] },
  'openrouter.ai': { choices: [{ message: { content: 'from openrouter' } }] },
}

function fakeFetch(status: Record<string, number>, calls: string[] = []) {
  return (async (input: RequestInfo | URL) => {
    const host = new URL(String(input)).host
    calls.push(host)
    const code = status[host] ?? 200
    return code === 200
      ? Response.json(ok[host])
      : new Response('{}', { status: code })
  }) as typeof fetch
}

beforeEach(resetCooldowns)

test('uses Grok first', async () => {
  const r = await generateWithFallback(keys, prompt, fakeFetch({}))
  assert.equal(r.provider, 'grok')
  assert.equal(r.text, 'from grok')
})

test('falls back to Gemini when Grok is rate limited, then skips Grok', async () => {
  const calls: string[] = []
  const f = fakeFetch({ 'api.grok.com': 429 }, calls)
  const r = await generateWithFallback(keys, prompt, f)
  assert.equal(r.text, 'from gemini')
  calls.length = 0
  await generateWithFallback(keys, prompt, f)
  assert.deepEqual(calls, ['generativelanguage.googleapis.com'])
})

test('continues down the chain and reports when all fail', async () => {
  const r = await generateWithFallback(
    keys,
    prompt,
    fakeFetch({ 'api.grok.com': 403, 'generativelanguage.googleapis.com': 503 }),
  )
  assert.equal(r.provider, 'groq')
  resetCooldowns()
  await assert.rejects(
    generateWithFallback(
      { OPENROUTER_API_KEY: 'o' },
      prompt,
      fakeFetch({ 'openrouter.ai': 429 }),
    ),
    AllProvidersFailed,
  )
})

test('falls back on network errors and empty responses', async () => {
  const f = (async (input: RequestInfo | URL) => {
    const host = new URL(String(input)).host
    if (host === 'api.grok.com') throw new TypeError('network')
    if (host === 'generativelanguage.googleapis.com') return Response.json({})
    return Response.json(ok[host])
  }) as typeof fetch
  assert.equal((await generateWithFallback(keys, prompt, f)).provider, 'groq')
})

test('respects custom order and skips missing keys', () => {
  const chain = providerChain({ ...keys, AI_PROVIDER_ORDER: 'openrouter,gemini,grok' })
  assert.deepEqual(chain.map((p) => p.id), ['gemini', 'grok'])
})

const project = 'test-project'
const pair = await crypto.subtle.generateKey(
  {
    name: 'RSASSA-PKCS1-v1_5',
    modulusLength: 2048,
    publicExponent: new Uint8Array([1, 0, 1]),
    hash: 'SHA-256',
  },
  true,
  ['sign', 'verify'],
)
const jwk = { ...(await crypto.subtle.exportKey('jwk', pair.publicKey)), kid: 'k1' }
const b64 = (v: unknown) => Buffer.from(JSON.stringify(v)).toString('base64url')

async function token(overrides: Record<string, unknown> = {}) {
  const now = Math.floor(Date.now() / 1000)
  const head = b64({ alg: 'RS256', kid: 'k1' })
  const body = b64({
    aud: project,
    iss: `https://securetoken.google.com/${project}`,
    sub: 'user1',
    email: 'me@example.com',
    email_verified: true,
    iat: now,
    auth_time: now,
    exp: now + 3600,
    ...overrides,
  })
  const sig = await crypto.subtle.sign(
    'RSASSA-PKCS1-v1_5',
    pair.privateKey,
    new TextEncoder().encode(`${head}.${body}`),
  )
  return `${head}.${body}.${Buffer.from(sig).toString('base64url')}`
}

const workerFetch = (async (input: RequestInfo | URL, init?: RequestInit) =>
  String(input).includes('googleapis.com/service_accounts')
    ? Response.json({ keys: [jwk] })
    : fakeFetch({ 'api.grok.com': 429 })(input, init)) as typeof fetch

const env: Env = { ...keys, FIREBASE_PROJECT_ID: project, AI_ALLOWED_USERS: 'me@example.com' }

function request(auth?: string, origin = 'https://cherit007.github.io') {
  return new Request('https://worker.test/explain', {
    method: 'POST',
    headers: { Origin: origin, ...(auth ? { Authorization: `Bearer ${auth}` } : {}) },
    body: JSON.stringify({ stem: '2+2?', options: { A: '4', B: '5' }, answerKey: 'A' }),
  })
}

test('worker explains for an allowed user', async () => {
  const res = await handleRequest(request(await token()), env, workerFetch)
  assert.equal(res.status, 200)
  assert.equal(((await res.json()) as { provider: string }).provider, 'gemini')
  assert.equal(res.headers.get('Access-Control-Allow-Origin'), 'https://cherit007.github.io')
})

test('worker rejects missing, invalid, and unlisted users', async () => {
  const status = async (r: Request, e = env) => (await handleRequest(r, e, workerFetch)).status
  assert.equal(await status(request()), 401)
  assert.equal(await status(request(await token({ exp: 1 }))), 401)
  assert.equal(await status(request(await token({ aud: 'other' }))), 401)
  const [h, , s] = (await token()).split('.')
  const forged = `${h}.${b64({ aud: project, sub: 'user1' })}.${s}`
  assert.equal(await status(request(forged)), 401)
  assert.equal(await status(request(await token({ email: 'x@example.com' }))), 403)
  assert.equal(await status(request(await token()), { ...env, AI_ALLOWED_USERS: '' }), 403)
  assert.equal(await status(request(await token(), 'https://evil.test')), 403)
})
