import { resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { buildApp } from './app'
import { openDb } from './db'
import { seedDemo } from './seed'

const here = fileURLToPath(new URL('.', import.meta.url))
const port = Number(process.env.PORT ?? 4000)
const host = process.env.HOST ?? '0.0.0.0'
const dbFile = process.env.DB_FILE ?? resolve(here, '../data/shipme.db')
const staticDir = process.env.STATIC_DIR ?? resolve(here, '../../app/dist')

const db = openDb(dbFile)
if (process.env.SEED_DEMO !== 'false') {
  const seeded = await seedDemo(db)
  if (seeded) console.log('Seeded demo accounts (password "shipme123"): sari@shipme.demo, rudi@shipme.demo, rajawali@shipme.demo, samudra@shipme.demo, lintas@shipme.demo')
}

const app = await buildApp({ db, staticDir, logger: process.env.LOG !== 'false' })
await app.listen({ port, host })

for (const signal of ['SIGINT', 'SIGTERM'] as const) {
  process.once(signal, () => {
    void app.close().then(() => {
      db.close()
      process.exit(0)
    })
  })
}
