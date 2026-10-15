import { useState, type FormEvent } from 'react'
import { CircleCheck, LogOut, Server } from 'lucide-react'
import { formatPhone, type User } from '@shipme/shared'
import { api } from '../api'
import { defaultServerUrl, describeServer, platform, serverUrl, setServerUrl } from '../config'
import { useSession } from '../session'
import { CarrierRecord, ErrorNote } from '../ui/bits'
import { TextField } from '../ui/fields'

export function Account({ user }: { user: User }) {
  const { signOut } = useSession()
  return (
    <div className="page narrow">
      <h1 className="page-title">Account</h1>
      <section className="card">
        <div className="profile">
          <span className="avatar" aria-hidden>
            {user.name.slice(0, 1).toUpperCase()}
          </span>
          <div>
            <h2>{user.company || user.name}</h2>
            <p className="muted">
              {user.company ? `${user.name} · ` : ''}
              {user.role === 'shipper' ? 'Shipper' : 'Carrier'}
            </p>
          </div>
        </div>
        <dl className="kv">
          <dt>Email</dt>
          <dd>{user.email}</dd>
          <dt>Phone</dt>
          <dd>{formatPhone(user.phone)}</dd>
          {user.stats && (
            <>
              <dt>Track record</dt>
              <dd>
                <CarrierRecord stats={user.stats} />
              </dd>
            </>
          )}
        </dl>
        {user.role === 'carrier' && (
          <p className="muted small">
            Shippers see your on-time record next to every bid. It counts deliveries made by the time you guaranteed in your
            winning bid.
          </p>
        )}
      </section>

      <section className="card">
        <h2 className="section-title">
          <Server size={18} aria-hidden /> Server
        </h2>
        <ServerSettings />
      </section>

      <button className="btn btn-ghost btn-block" onClick={() => void signOut()}>
        <LogOut size={18} aria-hidden /> Sign out
      </button>
      <p className="muted small center">Ship Me 0.1 · {platform}</p>
    </div>
  )
}

/** Lets the mobile/desktop apps point at any Ship Me server (e.g. your LAN IP during testing, or production). */
export function ServerSettings({ onSaved }: { onSaved?: () => void }) {
  const [url, setUrl] = useState(serverUrl())
  const [state, setState] = useState<'idle' | 'checking' | 'ok' | Error>('idle')

  const save = async (e: FormEvent) => {
    e.preventDefault()
    const previous = serverUrl()
    setServerUrl(url)
    setState('checking')
    try {
      await api.health()
      setState('ok')
      onSaved?.()
    } catch (err) {
      setServerUrl(previous)
      setState(err instanceof Error ? err : new Error(String(err)))
    }
  }

  return (
    <form className="stack" onSubmit={save}>
      <TextField
        label="Server address"
        type="url"
        inputMode="url"
        placeholder={defaultServerUrl() || window.location.origin}
        value={url}
        onChange={(v) => {
          setUrl(v)
          setState('idle')
        }}
        hint={`Currently ${describeServer()}. Leave empty for the default.`}
      />
      {state instanceof Error && <ErrorNote error={state} />}
      {state === 'ok' && (
        <p className="note note-ok">
          <CircleCheck size={18} aria-hidden /> Connected
        </p>
      )}
      <button className="btn btn-secondary" disabled={state === 'checking'}>
        {state === 'checking' ? 'Checking…' : 'Save & test connection'}
      </button>
    </form>
  )
}
