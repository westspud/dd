# Ship Me

A freight marketplace for Indonesia that runs as a reverse auction. A shipper posts a load with
its pickup and delivery addresses, package sizes and weights, preferred shipping method (air,
sea or road) and the time it must arrive. Carriers then bid on price and on the delivery time
they guarantee. The shipper picks a winner, and the carrier marks pickup and delivery in the
app. Each delivery is checked against the time the carrier promised.

One codebase ships to three places:

| Target | How |
| --- | --- |
| **Android** phones and tablets | Capacitor project in `app/android` (open it in Android Studio) |
| **macOS** desktop | Electron shell in `app/electron`, packaged as a `.dmg` by electron-builder |
| **Web** (any browser) | The same UI, served by the API server |

## How the auction works

- **Shippers** describe each package line: quantity, L × W × H (cm), and weight per piece (kg).
  The app shows actual weight, volume, and chargeable weight for every mode: air uses
  L×W×H ÷ 6000, road (trucking) uses ÷ 4000, and sea counts 1 m³ as 1,000 kg.
- **Addresses** follow Indonesian conventions: street with RT/RW, kelurahan/kecamatan,
  kota/kabupaten, all 38 provinces, a 5-digit kode pos, and a +62 phone number. Every province
  maps to its time zone (WIB, WITA or WIT). Times are entered and shown in the local time of
  the place they refer to: pickup times at the pickup address, deadlines at the delivery
  address.
- **Preferred method.** The shipper can set it as strict, or also accept bids by other methods.
  The form warns about awkward choices, such as road across islands (needs a RoRo ferry) or sea
  within one island.
- **Guaranteed delivery.** The shipper sets the latest acceptable arrival time. Each bid must
  promise a delivery time at or before it, and the winning bid's time becomes the guarantee.
  When the carrier marks the load delivered, the server records the time (carriers can't
  backdate it) and marks the job on time or late. Every carrier's **on-time record** appears
  next to their bids.
- **Bidding.** A carrier has one bid per load and can change or withdraw it while bidding is
  open. Once bidding closes, bids are binding. Carriers see the lowest bid and the bid count,
  but not who placed which bid. A new lowest bid in the last 5 minutes **extends bidding by
  5 minutes**, so last-second sniping doesn't win. An optional budget caps bids.
- **Award.** The shipper sees every bid with the carrier's record. Bids are labelled
  *Lowest* and *Fastest*. The shipper can award any bid, which doesn't have to be the cheapest.
  The other bidders are told the load went elsewhere.
- **Privacy.** Until a load is awarded, carriers see only the district, city, province and
  postal code. The street address and contact phone are revealed only to the winner.
- **Live updates.** New bids, outbid alerts, awards, pickup and delivery arrive instantly over
  WebSocket as in-app notifications. Lists refresh without reloading.

## Quick start

Requires **Node.js 22.13+** (the server uses the built-in `node:sqlite`).

```bash
cd ship-me
npm install
npm run dev
```

Open http://localhost:5173. The API runs on http://localhost:4000, and Vite proxies `/api` and
the WebSocket to it. On first start, the server seeds demo data: auctions in every state, from
open bidding through in transit to delivered on time or late. The demo accounts all use the
password `shipme123`. The sign-in screen also has one-tap demo buttons.

| Account | Role |
| --- | --- |
| `sari@shipme.demo` | Shipper (Toko Kayu Jepara) |
| `rudi@shipme.demo` | Shipper (CV Kopi Toraja Prima) |
| `samudra@shipme.demo` | Sea carrier |
| `rajawali@shipme.demo` | Air carrier |
| `lintas@shipme.demo` | Road carrier |

`npm run seed` wipes the database and reseeds it. Try a shipper on a phone-sized window and
a carrier in another browser profile to watch bids arrive live.

## Android

Prerequisites: Android Studio with SDK 36 and JDK 21.

```bash
npm run android          # builds the web UI, syncs it into app/android, opens Android Studio
```

Then press **Run**. The app needs a Ship Me server:

- **Emulator:** keep `npm run dev` (or `npm start`) running on your computer. The app
  defaults to `http://10.0.2.2:4000`, which is the emulator's address for your machine.
- **Real phone on the same Wi-Fi:** on the sign-in screen, open *Server settings* (or later,
  *Account → Server*) and enter `http://<your-computer's-LAN-IP>:4000`.
- **Production:** build with `VITE_API_URL=https://api.your-domain.id npm run android`, or set
  the address in the app. Debug builds may use plain HTTP. **Release builds only allow HTTPS**
  (`app/android/app/src/main/res/xml/network_security_config.xml`).

For Play Store builds, use *Build → Generate Signed App Bundle* in Android Studio. The app ID
is `id.shipme.app`; change it in `app/capacitor.config.ts` and
`app/android/app/build.gradle` before you publish. Launcher icons and splash screens are
generated from `app/assets/` with
`npx @capacitor/assets generate --android --iconBackgroundColor '#0b63ce' --splashBackgroundColor '#0b63ce'`.

## macOS

```bash
npm run mac:dev          # build the UI and open it in Electron
npm run mac              # on a Mac: build Ship Me-<version>-{arm64,x64}.dmg into app/release/
```

The desktop app talks to `http://localhost:4000` by default. Change it under
*Account → Server*. DMGs must be built on a Mac. Without a Developer ID certificate the app
is unsigned, so open it the first time with right-click → *Open*. To distribute it, set
`CSC_LINK`/`CSC_KEY_PASSWORD` and `APPLE_ID`/`APPLE_APP_SPECIFIC_PASSWORD`/`APPLE_TEAM_ID` so
electron-builder signs and notarizes it.

## Running a server for real

```bash
npm start                # builds the web UI, then serves API + UI on :4000
```

| Variable | Default | Meaning |
| --- | --- | --- |
| `PORT` / `HOST` | `4000` / `0.0.0.0` | Listen address |
| `DB_FILE` | `server/data/shipme.db` | SQLite database file |
| `SEED_DEMO` | `true` | Set to `false` in production so no demo accounts are created |
| `STATIC_DIR` | `app/dist` | Built web UI to serve at `/` |
| `LOG` | `true` | `false` silences request logs |

Put it behind an HTTPS reverse proxy (Caddy, nginx) that forwards WebSocket upgrades on
`/api/live`. A server in an Indonesian region (for example Jakarta) keeps latency low for
users. Sessions are random bearer tokens, stored hashed with a 30-day expiry. Passwords are
hashed with scrypt.

## Project layout

```
ship-me/
├── shared/   @shipme/shared — domain rules used by both server and app
│   └── src/  indonesia.ts (provinces, islands, WIB/WITA/WIT), freight.ts (modes, chargeable
│             weight), rules.ts (zod schemas, bid/timing checks, soft close), time.ts, format.ts
├── server/   @shipme/server — Fastify + node:sqlite + WebSocket
│   └── src/  app.ts (routes), shipments.ts (auction service), auth.ts, live.ts, seed.ts
└── app/      @shipme/app — React UI
    ├── src/       screens/ (Auth, ShipperHome, NewShipment, ShipmentDetail, Carrier, Account)
    ├── android/   Capacitor Android project
    └── electron/  macOS desktop shell
```

The same validation code runs on both sides. The app checks forms instantly with the shared
rules, and the server enforces the same rules as the authority.

### API

All endpoints are under `/api` and take `Authorization: Bearer <token>`.

| Method | Path | Who |
| --- | --- | --- |
| `POST` | `/auth/register`, `/auth/login`, `/auth/logout` | anyone |
| `GET` | `/me` | signed in |
| `GET` | `/shipments?scope=mine` | shipper |
| `GET` | `/shipments?scope=market\|bids\|jobs&mode=&origin=&destination=&sort=` | carrier |
| `POST` | `/shipments` | shipper |
| `GET` | `/shipments/:id` | owner, or a carrier (open loads and ones they bid on) |
| `POST` / `DELETE` | `/shipments/:id/bids` / `/shipments/:id/bids/mine` | carrier |
| `POST` | `/shipments/:id/award` · `/cancel` | owning shipper |
| `POST` | `/shipments/:id/pickup` · `/deliver` | winning carrier |
| `WS` | `/live?token=` | signed in: `shipment.updated` and `notification` messages |

## Checks

```bash
npm test        # shared rules + full API auction lifecycle (vitest)
npm run typecheck
```

## Not built yet

Payments and escrow, carrier verification (NIB/SIUP documents), proof-of-delivery photos and
signatures, maps and geocoding, push notifications when the app is closed (FCM/APNs), a Bahasa
Indonesia translation, and rate limiting on sign-in.
