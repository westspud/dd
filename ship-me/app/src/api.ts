import type {
  ApiErrorBody,
  AuthResponse,
  CreateShipmentInput,
  LoginInput,
  PlaceBidInput,
  RegisterInput,
  Shipment,
  ShippingMode,
  User
} from '@shipme/shared'
import { serverUrl } from './config'

const TOKEN_KEY = 'shipme.token'

export function storedToken(): string | null {
  try {
    return localStorage.getItem(TOKEN_KEY)
  } catch {
    return null
  }
}

export function storeToken(token: string | null): void {
  try {
    if (token) localStorage.setItem(TOKEN_KEY, token)
    else localStorage.removeItem(TOKEN_KEY)
  } catch {
    // Storage unavailable; the session lasts until the app closes.
  }
}

let token: string | null = storedToken()
export const setToken = (next: string | null): void => {
  token = next
  storeToken(next)
}

export class ApiError extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
    message: string,
    readonly fields: Record<string, string> = {}
  ) {
    super(message)
  }
}

async function request<T>(method: string, path: string, body?: unknown): Promise<T> {
  let res: Response
  try {
    res = await fetch(`${serverUrl()}${path}`, {
      method,
      headers: {
        ...(body === undefined ? {} : { 'content-type': 'application/json' }),
        ...(token ? { authorization: `Bearer ${token}` } : {})
      },
      body: body === undefined ? undefined : JSON.stringify(body)
    })
  } catch {
    throw new ApiError(0, 'offline', `Can't reach the Ship Me server. Check your connection or the server address in Account.`)
  }
  const data = (await res.json().catch(() => null)) as unknown
  if (!res.ok) {
    const err = (data as ApiErrorBody | null)?.error
    throw new ApiError(res.status, err?.code ?? 'http_error', err?.message ?? `Request failed (${res.status})`, err?.fields)
  }
  return data as T
}

export interface MarketFilters {
  mode?: ShippingMode
  origin?: string
  destination?: string
  sort?: 'closing' | 'newest'
}

export const api = {
  health: () => request<{ ok: boolean }>('GET', '/api/health'),
  login: (input: LoginInput) => request<AuthResponse>('POST', '/api/auth/login', input),
  register: (input: RegisterInput) => request<AuthResponse>('POST', '/api/auth/register', input),
  logout: () => request<{ ok: boolean }>('POST', '/api/auth/logout'),
  me: () => request<User>('GET', '/api/me'),
  list: (scope: 'mine' | 'market' | 'bids' | 'jobs', filters: MarketFilters = {}) => {
    const params = new URLSearchParams({ scope })
    for (const [k, v] of Object.entries(filters)) if (v) params.set(k, v)
    return request<Shipment[]>('GET', `/api/shipments?${params}`)
  },
  get: (id: string) => request<Shipment>('GET', `/api/shipments/${id}`),
  create: (input: CreateShipmentInput) => request<Shipment>('POST', '/api/shipments', input),
  bid: (id: string, input: PlaceBidInput) => request<Shipment>('POST', `/api/shipments/${id}/bids`, input),
  withdraw: (id: string) => request<Shipment>('DELETE', `/api/shipments/${id}/bids/mine`),
  award: (id: string, bidId: string) => request<Shipment>('POST', `/api/shipments/${id}/award`, { bidId }),
  pickup: (id: string) => request<Shipment>('POST', `/api/shipments/${id}/pickup`),
  deliver: (id: string) => request<Shipment>('POST', `/api/shipments/${id}/deliver`),
  cancel: (id: string) => request<Shipment>('POST', `/api/shipments/${id}/cancel`)
}
