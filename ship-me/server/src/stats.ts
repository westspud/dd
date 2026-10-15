import type { CarrierStats } from '@shipme/shared'
import type { Db } from './db'

/** Delivered jobs and how many met the guaranteed time promised in the winning bid. */
export function carrierStats(db: Db, carrierId: string): CarrierStats {
  const row = db
    .prepare(
      `SELECT COUNT(*) AS completed,
              COALESCE(SUM(CASE WHEN s.delivered_at <= b.deliver_by THEN 1 ELSE 0 END), 0) AS on_time
       FROM shipments s JOIN bids b ON b.id = s.winning_bid_id
       WHERE s.status = 'delivered' AND b.carrier_id = ?`
    )
    .get(carrierId) as { completed: number; on_time: number }
  return {
    completedJobs: row.completed,
    onTimeJobs: row.on_time,
    onTimeRate: row.completed > 0 ? row.on_time / row.completed : null
  }
}
