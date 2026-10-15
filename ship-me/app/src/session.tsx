import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import type { AuthResponse, User } from '@shipme/shared'
import { api, ApiError, setToken, storedToken } from './api'

interface Session {
  token: string | null
  user: User | null
  /** True while restoring a saved session. */
  loading: boolean
  /** Set when a saved session could not be checked because the server is unreachable. */
  error: ApiError | null
  retry: () => void
  signIn: (res: AuthResponse) => void
  signOut: () => Promise<void>
}

const SessionContext = createContext<Session | null>(null)

export function SessionProvider({ children }: { children: ReactNode }) {
  const queryClient = useQueryClient()
  const [token, setTokenState] = useState<string | null>(storedToken)

  const me = useQuery({
    queryKey: ['me', token],
    queryFn: api.me,
    enabled: token !== null,
    retry: (count, err) => err instanceof ApiError && err.status === 0 && count < 2,
    staleTime: 30_000
  })

  const clear = useCallback(() => {
    setToken(null)
    setTokenState(null)
    queryClient.clear()
  }, [queryClient])

  useEffect(() => {
    if (me.error instanceof ApiError && me.error.status === 401) clear()
  }, [me.error, clear])

  const value = useMemo<Session>(
    () => ({
      token,
      user: token ? (me.data ?? null) : null,
      loading: token !== null && me.isPending,
      error: me.error instanceof ApiError && me.error.status !== 401 ? me.error : null,
      retry: () => void me.refetch(),
      signIn: (res) => {
        setToken(res.token)
        queryClient.setQueryData(['me', res.token], res.user)
        setTokenState(res.token)
      },
      signOut: async () => {
        await api.logout().catch(() => undefined)
        clear()
      }
    }),
    [token, me, queryClient, clear]
  )

  return <SessionContext.Provider value={value}>{children}</SessionContext.Provider>
}

export function useSession(): Session {
  const session = useContext(SessionContext)
  if (!session) throw new Error('useSession outside SessionProvider')
  return session
}

/** For screens rendered only when signed in. */
export function useUser(): User {
  const { user } = useSession()
  if (!user) throw new Error('useUser while signed out')
  return user
}
