import { useState, type FormEvent } from 'react'
import { useMutation } from '@tanstack/react-query'
import { Boxes, Truck } from 'lucide-react'
import { fieldErrorsFromZod, registerSchema, type Role } from '@shipme/shared'
import { api, ApiError } from '../api'
import { useSession } from '../session'
import { ErrorNote, Logo, ModeIcon } from '../ui/bits'
import { TextField } from '../ui/fields'
import { ServerSettings } from './Account'

const DEMO_ACCOUNTS = [
  { email: 'sari@shipme.demo', label: 'Shipper', who: 'Sari · Toko Kayu Jepara' },
  { email: 'samudra@shipme.demo', label: 'Sea carrier', who: 'Samudra Nusantara Lines' },
  { email: 'rajawali@shipme.demo', label: 'Air carrier', who: 'Rajawali Air Cargo' },
  { email: 'lintas@shipme.demo', label: 'Road carrier', who: 'Lintas Jawa Trucking' }
]

export function AuthScreen() {
  const [mode, setMode] = useState<'signin' | 'register'>('signin')
  return (
    <div className="auth">
      <div className="auth-hero">
        <Logo size={56} />
        <h1>Ship Me</h1>
        <p>Post your cargo, let carriers bid, and get it delivered anywhere in Indonesia — by a time they guarantee.</p>
        <div className="hero-modes" aria-hidden>
          <ModeIcon mode="air" size={20} />
          <ModeIcon mode="sea" size={20} />
          <ModeIcon mode="road" size={20} />
        </div>
      </div>
      <div className="auth-card">
        <div className="segmented" role="tablist">
          <button role="tab" aria-selected={mode === 'signin'} onClick={() => setMode('signin')}>
            Sign in
          </button>
          <button role="tab" aria-selected={mode === 'register'} onClick={() => setMode('register')}>
            Create account
          </button>
        </div>
        {mode === 'signin' ? <SignIn /> : <Register />}
        <details className="server-details">
          <summary>Server settings</summary>
          <ServerSettings />
        </details>
      </div>
    </div>
  )
}

function SignIn() {
  const { signIn } = useSession()
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const login = useMutation({ mutationFn: api.login, onSuccess: signIn })

  const submit = (e: FormEvent) => {
    e.preventDefault()
    login.mutate({ email, password })
  }

  return (
    <>
      <form className="stack" onSubmit={submit}>
        <TextField label="Email" type="email" autoComplete="email" value={email} onChange={setEmail} required />
        <TextField
          label="Password"
          type="password"
          autoComplete="current-password"
          value={password}
          onChange={setPassword}
          required
        />
        {login.error && <ErrorNote error={login.error} />}
        <button className="btn btn-primary btn-block" disabled={login.isPending}>
          {login.isPending ? 'Signing in…' : 'Sign in'}
        </button>
      </form>
      <div className="demo">
        <p className="muted">Try a demo account (password “shipme123”):</p>
        <div className="demo-grid">
          {DEMO_ACCOUNTS.map((d) => (
            <button
              key={d.email}
              className="demo-account"
              disabled={login.isPending}
              onClick={() => login.mutate({ email: d.email, password: 'shipme123' })}
            >
              <strong>{d.label}</strong>
              <span>{d.who}</span>
            </button>
          ))}
        </div>
      </div>
    </>
  )
}

function Register() {
  const { signIn } = useSession()
  const [role, setRole] = useState<Role>('shipper')
  const [form, setForm] = useState({ name: '', company: '', email: '', phone: '', password: '' })
  const [errors, setErrors] = useState<Record<string, string>>({})
  const register = useMutation({
    mutationFn: api.register,
    onSuccess: signIn,
    onError: (err) => err instanceof ApiError && setErrors(err.fields)
  })
  const set = (key: keyof typeof form) => (value: string) => setForm((f) => ({ ...f, [key]: value }))

  const submit = (e: FormEvent) => {
    e.preventDefault()
    const input = { role, ...form }
    const parsed = registerSchema.safeParse(input)
    if (!parsed.success) return setErrors(fieldErrorsFromZod(parsed.error))
    setErrors({})
    register.mutate(input)
  }

  return (
    <form className="stack" onSubmit={submit} noValidate>
      <div className="role-picker" role="radiogroup" aria-label="I am">
        <button type="button" role="radio" aria-checked={role === 'shipper'} onClick={() => setRole('shipper')}>
          <Boxes size={24} aria-hidden />
          <strong>I need to ship</strong>
          <span>Post loads and pick the best bid</span>
        </button>
        <button type="button" role="radio" aria-checked={role === 'carrier'} onClick={() => setRole('carrier')}>
          <Truck size={24} aria-hidden />
          <strong>I'm a carrier</strong>
          <span>Bid on loads by air, sea or road</span>
        </button>
      </div>
      <TextField label="Your name" autoComplete="name" value={form.name} onChange={set('name')} error={errors.name} />
      <TextField
        label={role === 'carrier' ? 'Company (PT / CV)' : 'Company (optional)'}
        autoComplete="organization"
        value={form.company}
        onChange={set('company')}
        error={errors.company}
      />
      <TextField label="Email" type="email" autoComplete="email" value={form.email} onChange={set('email')} error={errors.email} />
      <TextField
        label="Phone / WhatsApp"
        type="tel"
        autoComplete="tel"
        placeholder="0812 3456 7890"
        value={form.phone}
        onChange={set('phone')}
        error={errors.phone}
      />
      <TextField
        label="Password"
        type="password"
        autoComplete="new-password"
        value={form.password}
        onChange={set('password')}
        error={errors.password}
        hint="At least 8 characters"
      />
      {register.error && !Object.keys(errors).length && <ErrorNote error={register.error} />}
      <button className="btn btn-primary btn-block" disabled={register.isPending}>
        {register.isPending ? 'Creating account…' : 'Create account'}
      </button>
    </form>
  )
}
