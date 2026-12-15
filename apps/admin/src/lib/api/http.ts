// One shape for every failure the app shows: the API's { error, ...extra }, a dropped connection, or a broken reply.
export class ApiFailure extends Error {
  status: number
  code: string
  extra: Record<string, unknown>
  constructor(status: number, code: string, extra: Record<string, unknown> = {}) {
    super(code)
    this.name = 'ApiFailure'
    this.status = status
    this.code = code
    this.extra = extra
  }
}

export type Method = 'GET' | 'POST' | 'PATCH' | 'PUT' | 'DELETE'

/** One HTTP call: JSON in, JSON out, failures as ApiFailure. */
export async function call<T>(fetchImpl: typeof fetch, base: string, method: Method, path: string, body: unknown, token: string | null): Promise<T> {
  const headers: Record<string, string> = { accept: 'application/json' }
  if (body !== undefined) headers['content-type'] = 'application/json'
  if (token) headers.authorization = `Bearer ${token}`
  let res: Response
  try {
    res = await fetchImpl(`${base}${path}`, { method, headers, body: body === undefined ? undefined : JSON.stringify(body) })
  } catch {
    throw new ApiFailure(0, 'network')
  }
  let data: unknown = null
  try {
    data = await res.json()
  } catch {
    // Not JSON (a proxy's error page, or an empty body): nothing the app can read.
    throw new ApiFailure(res.status, 'internal')
  }
  if (!res.ok) {
    const { error, ...extra } = (data ?? {}) as { error?: string } & Record<string, unknown>
    throw new ApiFailure(res.status, typeof error === 'string' ? error : 'internal', extra)
  }
  return data as T
}
