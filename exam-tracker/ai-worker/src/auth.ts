/** Verify a Firebase Auth ID token with WebCrypto. */

const JWKS_URL =
  'https://www.googleapis.com/service_accounts/v1/jwk/securetoken%40system.gserviceaccount.com'

type Jwk = JsonWebKey & { kid?: string }

export type FirebaseUser = { uid: string; email: string }

let jwks: { keys: Jwk[]; expires: number } | null = null

function b64urlBytes(input: string): Uint8Array<ArrayBuffer> {
  const b64 = input.replace(/-/g, '+').replace(/_/g, '/')
  const bin = atob(b64.padEnd(Math.ceil(b64.length / 4) * 4, '='))
  const out = new Uint8Array(bin.length)
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i)
  return out
}

function decodeJson(part: string): Record<string, unknown> {
  return JSON.parse(new TextDecoder().decode(b64urlBytes(part)))
}

async function getKeys(fetchImpl: typeof fetch): Promise<Jwk[]> {
  if (jwks && jwks.expires > Date.now()) return jwks.keys
  const res = await fetchImpl(JWKS_URL)
  if (!res.ok) throw new Error('Could not load Firebase signing keys')
  const body = (await res.json()) as { keys?: Jwk[] }
  const maxAge = Number(
    /max-age=(\d+)/.exec(res.headers.get('cache-control') || '')?.[1] || 3600,
  )
  jwks = { keys: body.keys ?? [], expires: Date.now() + maxAge * 1000 }
  return jwks.keys
}

export async function verifyFirebaseToken(
  token: string,
  projectId: string,
  fetchImpl: typeof fetch = fetch,
): Promise<FirebaseUser | null> {
  const parts = token.split('.')
  if (parts.length !== 3) return null
  const [head, payload, sig] = parts as [string, string, string]
  let header: Record<string, unknown>
  let claims: Record<string, unknown>
  try {
    header = decodeJson(head)
    claims = decodeJson(payload)
  } catch {
    return null
  }
  if (header.alg !== 'RS256' || typeof header.kid !== 'string') return null

  const now = Math.floor(Date.now() / 1000)
  const skew = 60
  if (claims.aud !== projectId) return null
  if (claims.iss !== `https://securetoken.google.com/${projectId}`) return null
  if (typeof claims.exp !== 'number' || claims.exp <= now) return null
  if (typeof claims.iat !== 'number' || claims.iat > now + skew) return null
  if (typeof claims.auth_time !== 'number' || claims.auth_time > now + skew)
    return null
  if (typeof claims.sub !== 'string' || !claims.sub) return null

  const jwk = (await getKeys(fetchImpl)).find((k) => k.kid === header.kid)
  if (!jwk) return null
  const key = await crypto.subtle.importKey(
    'jwk',
    jwk,
    { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' },
    false,
    ['verify'],
  )
  let valid = false
  try {
    valid = await crypto.subtle.verify(
      'RSASSA-PKCS1-v1_5',
      key,
      b64urlBytes(sig),
      new TextEncoder().encode(`${head}.${payload}`),
    )
  } catch {
    return null
  }
  if (!valid) return null
  const email =
    typeof claims.email === 'string' && claims.email_verified === true
      ? claims.email.toLowerCase()
      : ''
  return { uid: claims.sub, email }
}

/** Allowlist of emails or uids. An empty list allows nobody. */
export function isAllowed(user: FirebaseUser, allowlist: string | undefined) {
  const entries = (allowlist || '')
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean)
  return entries.some(
    (entry) =>
      entry === user.uid ||
      (user.email !== '' && entry.toLowerCase() === user.email),
  )
}
