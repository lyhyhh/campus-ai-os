import { mkdirSync } from "fs"
import path from "path"
import { DatabaseSync } from "node:sqlite"
import { marketDbPath } from "@/lib/paths"
import type { SkillSource } from "@/lib/types"

export type MarketListing = {
  id: string
  ownerId: string
  source: Exclude<SkillSource, "builtin">
  published: boolean
  publishedAt: string
}

type ListingRow = {
  id: string
  owner_id: string
  source: string
  published: number
  published_at: string
}

const globalDb = globalThis as unknown as { skillMarketDb?: DatabaseSync }

function database() {
  if (!globalDb.skillMarketDb) {
    mkdirSync(path.dirname(marketDbPath), { recursive: true })
    const db = new DatabaseSync(marketDbPath)
    db.exec(`CREATE TABLE IF NOT EXISTS listings (
      id TEXT PRIMARY KEY,
      owner_id TEXT NOT NULL,
      source TEXT NOT NULL,
      published INTEGER NOT NULL,
      published_at TEXT NOT NULL
    )`)
    globalDb.skillMarketDb = db
  }
  return globalDb.skillMarketDb
}

function mapRow(row: ListingRow): MarketListing {
  const source = row.source === "upload" ? "upload" : "created"
  return {
    id: row.id,
    ownerId: row.owner_id,
    source,
    published: row.published === 1,
    publishedAt: row.published_at,
  }
}

export function listListings() {
  const rows = database().prepare("SELECT id, owner_id, source, published, published_at FROM listings").all() as ListingRow[]
  return rows.map(mapRow)
}

export function getListing(id: string) {
  const row = database().prepare("SELECT id, owner_id, source, published, published_at FROM listings WHERE id = ?").get(id) as ListingRow | undefined
  return row ? mapRow(row) : null
}

export function upsertListing(listing: MarketListing) {
  database()
    .prepare(
      `INSERT INTO listings (id, owner_id, source, published, published_at)
       VALUES (?, ?, ?, ?, ?)
       ON CONFLICT(id) DO UPDATE SET
         owner_id = excluded.owner_id,
         source = excluded.source,
         published = excluded.published,
         published_at = excluded.published_at`,
    )
    .run(listing.id, listing.ownerId, listing.source, listing.published ? 1 : 0, listing.publishedAt)
}

export function setListingPublished(id: string, published: boolean) {
  database().prepare("UPDATE listings SET published = ? WHERE id = ?").run(published ? 1 : 0, id)
}

export function removeListing(id: string) {
  database().prepare("DELETE FROM listings WHERE id = ?").run(id)
}
