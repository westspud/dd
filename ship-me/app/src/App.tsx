import { useCallback, useEffect } from 'react'
import { Boxes, Gavel, PlusCircle, Search, Truck, UserRound, WifiOff } from 'lucide-react'
import type { LiveMessage, User } from '@shipme/shared'
import { describeServer } from './config'
import { useLiveUpdates, type LiveStatus } from './live'
import { match, navigate, useRoute } from './router'
import { useSession } from './session'
import { useToast } from './toast'
import { Empty, Logo, Spinner } from './ui/bits'
import { Account, ServerSettings } from './screens/Account'
import { AuthScreen } from './screens/Auth'
import { CarrierBids, CarrierJobs, Market } from './screens/Carrier'
import { NewShipment } from './screens/NewShipment'
import { ShipmentDetail } from './screens/ShipmentDetail'
import { ShipperHome } from './screens/ShipperHome'

export function App() {
  const session = useSession()
  if (session.loading) {
    return (
      <div className="splash">
        <Logo size={56} />
        <Spinner label="Connecting" />
      </div>
    )
  }
  if (!session.user) {
    if (session.error) return <Unreachable onRetry={session.retry} />
    return <AuthScreen />
  }
  return <Shell user={session.user} token={session.token!} />
}

const NAV = {
  shipper: [
    { to: '/', label: 'Shipments', icon: Boxes },
    { to: '/new', label: 'New shipment', icon: PlusCircle },
    { to: '/account', label: 'Account', icon: UserRound }
  ],
  carrier: [
    { to: '/', label: 'Find loads', icon: Search },
    { to: '/bids', label: 'My bids', icon: Gavel },
    { to: '/jobs', label: 'Jobs', icon: Truck },
    { to: '/account', label: 'Account', icon: UserRound }
  ]
}

function Shell({ user, token }: { user: User; token: string }) {
  const route = useRoute()
  const toast = useToast()
  const onNotification = useCallback(
    (n: Extract<LiveMessage, { type: 'notification' }>) =>
      toast({ title: n.title, body: n.body, tone: n.tone, onOpen: () => navigate(`/s/${n.shipmentId}`) }),
    [toast]
  )
  const live = useLiveUpdates(token, onNotification)
  useEffect(() => window.scrollTo(0, 0), [route])
  const nav = NAV[user.role]
  const active = (to: string) => (to === '/' ? route === '/' : route.startsWith(to))

  return (
    <div className="shell">
      <header className="topbar">
        <a className="brand" href="#/">
          <Logo size={30} />
          <span>Ship Me</span>
        </a>
        <span className="role-tag">{user.role === 'shipper' ? 'Shipper' : 'Carrier'}</span>
        <LiveDot status={live} />
      </header>
      <nav className="nav" aria-label="Main">
        {nav.map(({ to, label, icon: Icon }) => (
          <a key={to} href={`#${to}`} className={active(to) ? 'active' : ''} aria-current={active(to) ? 'page' : undefined}>
            <Icon size={22} aria-hidden />
            <span>{label}</span>
          </a>
        ))}
      </nav>
      <main className="content">
        <Screen route={route} user={user} />
      </main>
    </div>
  )
}

function Screen({ route, user }: { route: string; user: User }) {
  const detail = match('/s/:id', route)
  if (detail) return <ShipmentDetail key={detail.id} id={detail.id} user={user} />
  if (route === '/account') return <Account user={user} />
  if (user.role === 'shipper') {
    if (route === '/') return <ShipperHome />
    if (route === '/new') return <NewShipment />
  } else {
    if (route === '/') return <Market />
    if (route === '/bids') return <CarrierBids />
    if (route === '/jobs') return <CarrierJobs />
  }
  return (
    <Empty icon={<Boxes size={28} />} title="Nothing here">
      <a className="btn btn-primary" href="#/">
        Back to start
      </a>
    </Empty>
  )
}

function LiveDot({ status }: { status: LiveStatus }) {
  const label = status === 'live' ? 'Live' : status === 'connecting' ? 'Connecting' : 'Offline'
  return (
    <span className={`live live-${status}`} title={`Live updates: ${label}`}>
      <span className="live-dot" aria-hidden />
      {label}
    </span>
  )
}

function Unreachable({ onRetry }: { onRetry: () => void }) {
  return (
    <div className="auth">
      <div className="auth-card">
        <Empty icon={<WifiOff size={28} />} title="Can't reach the server">
          <p className="muted">
            Ship Me is trying <code>{describeServer()}</code>. Check your connection, or point the app at your server.
          </p>
          <button className="btn btn-primary" onClick={onRetry}>
            Try again
          </button>
        </Empty>
        <ServerSettings onSaved={onRetry} />
      </div>
    </div>
  )
}
