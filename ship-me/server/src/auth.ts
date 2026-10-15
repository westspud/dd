import { createHash, randomBytes, randomUUID, scrypt, timingSafeEqual } from 'node:crypto'
import { promisify } from 'node:util'
import { registerSchema, type RegisterInput, type User } from '@shipme/shared'
import type { Db, UserRow } from './db'
import { ApiError } from './errors'
import { carrierStats } from './stats'

const scryptAsync = promisify(scrypt) as (pw: string, salt: Buffer, len: number, opts: object) => Promise<Buffer>
const SCRYPT = { N: 16384, r: 8, p: 1 }
const KEY_LEN = 64
const SESSION_DAYS = 30

export async function hashPassword(password: string): Promise<string> {
  const salt = randomBytes(16)
  const key = await scryptAsync(password, salt, KEY_LEN, SCRYPT)
  return `scrypt$${salt.toString('base64')}$${key.toString('base64')}`
}

export async function verifyPassword(password: string, stored: string): Promise<boolean> {
  const [scheme, saltB64, keyB64] = stored.split('$')
  if (scheme !== 'scrypt' || !saltB64 || !keyB64) return false
  const expected = Buffer.from(keyB64, 'base64')
  const actual = await scryptAsync(password, Buffer.from(saltB64, 'base64'), expected.length, SCRYPT)
  return timingSafeEqual(actual, expected)
}

const hashToken = (token: string): string => createHash('sha256').update(token).digest('hex')

export function toUser(db: Db, row: UserRow): User {
  return {
    id: row.id,
    role: row.role,
    name: row.name,
    company: row.company,
    email: row.email,
    phone: row.phone,
    createdAt: row.created_at,
    stats: row.role === 'carrier' ? carrierStats(db, row.id) : null
  }
}

export async function registerUser(db: Db, input: RegisterInput, now: Date): Promise<UserRow> {
  const data = registerSchema.parse(input)
  if (db.prepare('SELECT 1 FROM users WHERE email = ?').get(data.email)) {
    throw new ApiError(409, 'email_taken', 'An account with this email already exists', {
      email: 'Already registered — sign in instead'
    })
  }
  const row: UserRow = {
    id: randomUUID(),
    role: data.role,
    name: data.name,
    company: data.company,
    email: data.email,
    phone: data.phone,
    password_hash: await hashPassword(data.password),
    created_at: now.toISOString()
  }
  db.prepare(
    `INSERT INTO users (id, role, name, company, email, phone, password_hash, created_at)
     VALUES (:id, :role, :name, :company, :email, :phone, :password_hash, :created_at)`
  ).run({ ...row })
  return row
}

const DUMMY_HASH = `scrypt$${Buffer.alloc(16).toString('base64')}$${Buffer.alloc(KEY_LEN).toString('base64')}`

export async function authenticate(db: Db, email: string, password: string): Promise<UserRow> {
  const row = db.prepare('SELECT * FROM users WHERE email = ?').get(email) as UserRow | undefined
  const badCredentials = new ApiError(401, 'bad_credentials', 'Email or password is incorrect')
  if (!row) {
    // Hash anyway so response time does not reveal which emails have accounts.
    await verifyPassword(password, DUMMY_HASH)
    throw badCredentials
  }
  if (!(await verifyPassword(password, row.password_hash))) throw badCredentials
  return row
}

export function createSession(db: Db, userId: string, now: Date): string {
  const token = randomBytes(32).toString('base64url')
  const expires = new Date(now.getTime() + SESSION_DAYS * 86_400_000)
  db.prepare('INSERT INTO sessions (token_hash, user_id, created_at, expires_at) VALUES (?, ?, ?, ?)').run(
    hashToken(token),
    userId,
    now.toISOString(),
    expires.toISOString()
  )
  return token
}

export function resolveSession(db: Db, token: string, now: Date): UserRow | null {
  const row = db
    .prepare(
      `SELECT u.* FROM sessions s JOIN users u ON u.id = s.user_id
       WHERE s.token_hash = ? AND s.expires_at > ?`
    )
    .get(hashToken(token), now.toISOString()) as UserRow | undefined
  return row ?? null
}

export function deleteSession(db: Db, token: string): void {
  db.prepare('DELETE FROM sessions WHERE token_hash = ?').run(hashToken(token))
}
