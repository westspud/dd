import { resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import type { AddressInput, CreateShipmentInput, PlaceBidInput } from '@shipme/shared'
import { registerUser } from './auth'
import { openDb, type Db, type UserRow } from './db'
import { silentPublisher } from './live'
import { ShipmentService } from './shipments'

export const DEMO_PASSWORD = 'shipme123'

const HOUR = 3_600_000

/**
 * Fills an empty database with demo accounts and auctions in every state, dated relative to
 * `now` so the demo always looks live. Everything goes through the real service, so the seed
 * obeys the same auction rules as the app. Returns false if the database already has users.
 */
export async function seedDemo(db: Db, now = new Date()): Promise<boolean> {
  if (db.prepare('SELECT 1 FROM users LIMIT 1').get()) return false

  let clock = now
  const at = (hours: number): Date => new Date(now.getTime() + hours * HOUR)
  // Deadlines and planned times land on the hour, like people actually pick them.
  const iso = (hours: number): string => new Date(Math.round(at(hours).getTime() / HOUR) * HOUR).toISOString()
  const service = new ShipmentService(db, silentPublisher, () => clock)
  const user = (role: UserRow['role'], name: string, company: string, email: string, phone: string) =>
    registerUser(db, { role, name, company, email, phone, password: DEMO_PASSWORD }, at(-24 * 30))

  const sari = await user('shipper', 'Sari Wulandari', 'Toko Kayu Jepara', 'sari@shipme.demo', '0812 2001 1001')
  const rudi = await user('shipper', 'Rudi Hartono', 'CV Kopi Toraja Prima', 'rudi@shipme.demo', '0813 4002 2002')
  const rajawali = await user('carrier', 'Andi Pratama', 'Rajawali Air Cargo', 'rajawali@shipme.demo', '0811 9003 3003')
  const samudra = await user('carrier', 'Made Wirawan', 'Samudra Nusantara Lines', 'samudra@shipme.demo', '0812 3804 4004')
  const lintas = await user('carrier', 'Dewi Lestari', 'Lintas Jawa Trucking', 'lintas@shipme.demo', '0815 7005 5005')

  const place = (
    city: string,
    district: string,
    provinceId: AddressInput['provinceId'],
    postalCode: string,
    street: string,
    contactName: string,
    phone: string
  ): AddressInput => ({ city, district, provinceId, postalCode, street, contactName, phone, notes: '' })

  const jepara = place('Jepara', 'Tahunan', 'jawa-tengah', '59427', 'Jl. Raya Tahunan No. 18', 'Sari Wulandari', '0812 2001 1001')
  const denpasar = place('Denpasar', 'Sanur, Denpasar Selatan', 'bali', '80228', 'Jl. Danau Tamblingan No. 45', 'Ketut Arsana', '0819 3610 2210')
  const pekalongan = place('Pekalongan', 'Pekalongan Barat', 'jawa-tengah', '51111', 'Jl. Hayam Wuruk No. 7', 'Sari Wulandari', '0812 2001 1001')
  const makassar = place('Makassar', 'Ujung Pandang', 'sulawesi-selatan', '90111', 'Jl. Somba Opu No. 120', 'Andi Mappanyukki', '0852 4210 7781')
  const toraja = place('Rantepao', 'Rantepao, Toraja Utara', 'sulawesi-selatan', '91831', 'Jl. Pongtiku No. 31', 'Rudi Hartono', '0813 4002 2002')
  const surabaya = place('Surabaya', 'Pabean Cantian', 'jawa-timur', '60165', 'Jl. Kalimas Baru No. 52, Gudang 3', 'Hendra Wijaya', '0816 5300 1188')
  const jakarta = place('Jakarta Pusat', 'Gambir', 'dki-jakarta', '10110', 'Jl. Medan Merdeka Barat No. 9, Lt. 5', 'Sari Wulandari', '0812 2001 1001')
  const jayapura = place('Jayapura', 'Jayapura Utara', 'papua', '99111', 'Jl. Ahmad Yani No. 14', 'Yohanes Wenda', '0821 9802 4455')
  const balikpapan = place('Balikpapan', 'Balikpapan Kota', 'kalimantan-timur', '76111', 'Jl. Jenderal Sudirman No. 88', 'Rina Kartika', '0822 5401 3377')
  const bandung = place('Bandung', 'Bandung Wetan', 'jawa-barat', '40115', 'Jl. Riau No. 66', 'Agus Setiawan', '0817 2205 9001')
  const medan = place('Medan', 'Medan Petisah', 'sumatera-utara', '20112', 'Jl. Gatot Subroto No. 210', 'Butet Simanjuntak', '0813 6107 8890')
  const semarang = place('Semarang', 'Semarang Tengah', 'jawa-tengah', '50132', 'Jl. Pemuda No. 150', 'Rudi Hartono', '0813 4002 2002')
  const yogya = place('Yogyakarta', 'Gondokusuman', 'di-yogyakarta', '55224', 'Jl. Urip Sumoharjo No. 23', 'Wahyu Nugroho', '0818 2740 6612')

  const ship = (owner: UserRow, createdAt: number, input: Omit<CreateShipmentInput, 'pickupReadyAt' | 'deliverBy' | 'biddingClosesAt'> & {
    readyAt: number
    deliverBy: number
    closesAt: number
  }): string => {
    clock = at(createdAt)
    const { readyAt, deliverBy, closesAt, ...rest } = input
    return service.create(owner, { ...rest, pickupReadyAt: iso(readyAt), deliverBy: iso(deliverBy), biddingClosesAt: iso(closesAt) }).id
  }
  const bid = (carrier: UserRow, shipmentId: string, placedAt: number, b: Omit<PlaceBidInput, 'pickupAt' | 'deliverBy'> & { pickupAt: number; deliverBy: number }): string => {
    clock = at(placedAt)
    return service.placeBid(carrier, shipmentId, { ...b, pickupAt: iso(b.pickupAt), deliverBy: iso(b.deliverBy) }).myBid!.id
  }
  const award = (owner: UserRow, shipmentId: string, bidId: string, when: number) => {
    clock = at(when)
    service.award(owner, shipmentId, { bidId })
  }
  const pickup = (carrier: UserRow, shipmentId: string, when: number) => {
    clock = at(when)
    service.markPickedUp(carrier, shipmentId)
  }
  const deliver = (carrier: UserRow, shipmentId: string, when: number) => {
    clock = at(when)
    service.markDelivered(carrier, shipmentId)
  }

  // ── Completed jobs (give carriers an on-time track record) ──────────────────
  const archive = ship(sari, -24 * 8, {
    title: 'Office archive boxes',
    category: 'documents',
    packages: [{ quantity: 14, lengthCm: 45, widthCm: 35, heightCm: 30, weightKg: 11 }],
    pickup: jakarta,
    delivery: bandung,
    preferredMode: 'road',
    readyAt: -24 * 7.4,
    deliverBy: -24 * 6,
    closesAt: -24 * 7.5
  })
  const archiveBid = bid(lintas, archive, -24 * 7.9, { amountIdr: 1_150_000, mode: 'road', pickupAt: -24 * 7.4, deliverBy: -24 * 6.5 })
  award(sari, archive, archiveBid, -24 * 7.45)
  pickup(lintas, archive, -24 * 7.3)
  deliver(lintas, archive, -24 * 6.8)

  const samples = ship(rudi, -24 * 12, {
    title: 'Coffee samples for Jakarta buyers',
    category: 'food',
    packages: [{ quantity: 6, lengthCm: 40, widthCm: 30, heightCm: 25, weightKg: 9 }],
    pickup: toraja,
    delivery: { ...jakarta, contactName: 'Linda Kusuma', phone: '0812 8800 4321' },
    preferredMode: 'air',
    readyAt: -24 * 11,
    deliverBy: -24 * 9,
    closesAt: -24 * 11.5
  })
  const samplesBid = bid(rajawali, samples, -24 * 11.8, { amountIdr: 1_480_000, mode: 'air', pickupAt: -24 * 11, deliverBy: -24 * 10 })
  award(rudi, samples, samplesBid, -24 * 11.4)
  pickup(rajawali, samples, -24 * 10.9)
  deliver(rajawali, samples, -24 * 10.2)

  const parts = ship(sari, -24 * 6, {
    title: 'CNC router spare parts',
    category: 'machinery',
    packages: [{ quantity: 2, lengthCm: 80, widthCm: 60, heightCm: 50, weightKg: 42 }],
    pickup: jakarta,
    delivery: medan,
    preferredMode: 'air',
    readyAt: -24 * 5.5,
    deliverBy: -24 * 3,
    closesAt: -24 * 5.6
  })
  const partsBid = bid(rajawali, parts, -24 * 5.9, { amountIdr: 2_900_000, mode: 'air', pickupAt: -24 * 5.5, deliverBy: -24 * 4 })
  award(sari, parts, partsBid, -24 * 5.55)
  pickup(rajawali, parts, -24 * 5.4)
  deliver(rajawali, parts, -24 * 4 + 3) // three hours past the guaranteed time

  // ── In progress ────────────────────────────────────────────────────────────
  const rattan = ship(sari, -24 * 3, {
    title: 'Rattan lounge chairs for hotel fit-out',
    category: 'furniture',
    description: 'Wrapped in bubble film; please keep upright and dry.',
    packages: [{ quantity: 24, lengthCm: 75, widthCm: 70, heightCm: 85, weightKg: 9 }],
    pickup: surabaya,
    delivery: balikpapan,
    preferredMode: 'sea',
    readyAt: -24 * 2.4,
    deliverBy: 24 * 3,
    closesAt: -24 * 2.5
  })
  const rattanBid = bid(samudra, rattan, -24 * 2.8, {
    amountIdr: 5_800_000,
    mode: 'sea',
    pickupAt: -24 * 2,
    deliverBy: 24 * 2,
    note: 'Consolidated LCL via Tanjung Perak → Semayang, door delivery by our own truck.'
  })
  award(sari, rattan, rattanBid, -24 * 2.45)
  pickup(samudra, rattan, -24 * 1.9)

  const cartons = ship(rudi, -24, {
    title: 'Coffee packaging cartons',
    category: 'general',
    packages: [{ quantity: 40, lengthCm: 60, widthCm: 40, heightCm: 40, weightKg: 4 }],
    pickup: semarang,
    delivery: yogya,
    preferredMode: 'road',
    readyAt: 6,
    deliverBy: 30,
    closesAt: -3
  })
  const cartonsBid = bid(lintas, cartons, -20, { amountIdr: 950_000, mode: 'road', pickupAt: 6, deliverBy: 20 })
  award(rudi, cartons, cartonsBid, -2)

  // ── Open auctions ──────────────────────────────────────────────────────────
  const tiles = ship(sari, -24, {
    title: 'Ceramic floor tiles, 60 boxes',
    category: 'building_materials',
    packages: [{ quantity: 60, lengthCm: 62, widthCm: 62, heightCm: 10, weightKg: 26 }],
    pickup: bandung,
    delivery: surabaya,
    preferredMode: 'road',
    acceptOtherModes: true,
    readyAt: 4,
    deliverBy: 24 * 4,
    closesAt: -1
  })
  bid(lintas, tiles, -20, { amountIdr: 4_200_000, mode: 'road', pickupAt: 6, deliverBy: 48 })
  bid(samudra, tiles, -18, { amountIdr: 3_600_000, mode: 'sea', pickupAt: 8, deliverBy: 24 * 3.5, note: 'Coastal feeder via Tanjung Priok.' })

  const laptops = ship(sari, -1, {
    title: 'Laptops for branch office (12 units)',
    category: 'electronics',
    description: 'Original boxes on one pallet. Declared value for insurance.',
    declaredValueIdr: 180_000_000,
    packages: [{ quantity: 1, lengthCm: 120, widthCm: 80, heightCm: 70, weightKg: 48 }],
    pickup: jakarta,
    delivery: jayapura,
    preferredMode: 'air',
    readyAt: 3,
    deliverBy: 72,
    closesAt: 0.75
  })
  bid(rajawali, laptops, -0.5, { amountIdr: 2_750_000, mode: 'air', pickupAt: 4, deliverBy: 40, note: 'CGK → DJJ direct, insured handling.' })

  const batik = ship(sari, -5, {
    title: 'Batik fabric rolls',
    category: 'general',
    packages: [
      { quantity: 30, lengthCm: 120, widthCm: 25, heightCm: 25, weightKg: 18 },
      { quantity: 4, lengthCm: 60, widthCm: 40, heightCm: 40, weightKg: 12 }
    ],
    pickup: pekalongan,
    delivery: makassar,
    preferredMode: 'sea',
    acceptOtherModes: true,
    maxBudgetIdr: 6_000_000,
    readyAt: 6,
    deliverBy: 24 * 7,
    closesAt: 2
  })
  bid(samudra, batik, -4, { amountIdr: 2_150_000, mode: 'sea', pickupAt: 8, deliverBy: 24 * 6 })
  bid(rajawali, batik, -3, { amountIdr: 3_900_000, mode: 'air', pickupAt: 7, deliverBy: 48 })

  const teak = ship(sari, -3, {
    title: 'Teak dining set (table + 6 chairs)',
    category: 'furniture',
    description: 'Hand-carved Jepara teak. Blanket-wrapped; needs two people to lift the table.',
    packages: [
      { quantity: 1, lengthCm: 200, widthCm: 100, heightCm: 80, weightKg: 60 },
      { quantity: 6, lengthCm: 50, widthCm: 50, heightCm: 100, weightKg: 8 }
    ],
    pickup: jepara,
    delivery: denpasar,
    preferredMode: 'road',
    maxBudgetIdr: 4_500_000,
    readyAt: 24,
    deliverBy: 24 * 5,
    closesAt: 20
  })
  bid(lintas, teak, -2, { amountIdr: 3_400_000, mode: 'road', pickupAt: 26, deliverBy: 24 * 3, note: 'Via Ketapang–Gilimanuk ferry.' })

  ship(rudi, -2, {
    title: 'Arabica green beans, 20 sacks',
    category: 'food',
    description: 'Jute sacks on 2 pallets. Keep dry.',
    packages: [{ quantity: 20, lengthCm: 90, widthCm: 55, heightCm: 20, weightKg: 60 }],
    pickup: toraja,
    delivery: surabaya,
    preferredMode: 'sea',
    readyAt: 36,
    deliverBy: 24 * 10,
    closesAt: 30
  })

  return true
}

// `npm run seed` wipes the database and reseeds it.
if (process.argv[1] && fileURLToPath(import.meta.url) === resolve(process.argv[1])) {
  const here = fileURLToPath(new URL('.', import.meta.url))
  const db = openDb(process.env.DB_FILE ?? resolve(here, '../data/shipme.db'))
  if (process.argv.includes('--reset')) {
    db.exec('DELETE FROM events; DELETE FROM bids; DELETE FROM shipments; DELETE FROM sessions; DELETE FROM users;')
  }
  const seeded = await seedDemo(db)
  console.log(seeded ? `Seeded demo data. Password for every demo account: ${DEMO_PASSWORD}` : 'Database already has data; use --reset.')
  db.close()
}
