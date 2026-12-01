// The creation-time asset configuration (POST /api/projects asset_seeds):
// operator-declared address segments — a CIDR block or a domain, optional
// ports — that become asset records in the new project. Assets only: no rule
// row, no fence change; bulk data goes through the project's own file import.
//
// The draft→payload judgment lives here, not in the dialog, so the whole
// draft is judged as one at submit time: a bad port names its row, and an
// emptied row is the operator clearing the form, not a seed.
import type { AssetSeed } from '@/lib/types'

export type AssetSeedKind = AssetSeed['kind']

export const ASSET_SEED_KINDS: { id: AssetSeedKind; label: string }[] = [
  { id: 'cidr', label: '网段 CIDR' },
  { id: 'domain', label: '域名' },
]

/** One editable asset row. Ports stay a draft string until submit: the row is
 *  judged as a whole, so a half-typed port list must not light up an error on
 *  every keystroke. */
export interface AssetSeedDraft {
  kind: AssetSeedKind
  value: string
  ports: string
}

export function emptyAssetSeed(): AssetSeedDraft {
  return { kind: 'cidr', value: '', ports: '' }
}

/** Draft rows → the wire shape. A row with nothing in it is dropped; a row
 *  with ports but no segment is a mistake and names itself in the problem.
 *  Ports split on commas (half or full width) and whitespace; each must be a
 *  1-65535 integer — the server re-validates through the store's own
 *  normalizer, but the field-level error belongs to the row that has it. */
export function assetSeedsPayload(rows: AssetSeedDraft[]): { seeds?: AssetSeed[]; problem?: string } {
  const seeds: AssetSeed[] = []
  for (let i = 0; i < rows.length; i++) {
    const row = rows[i]
    const value = row.value.trim()
    const ports = (row.ports ?? '').trim()
    if (!value && !ports) continue
    if (!value) return { problem: `地址段 ${i + 1}：填了端口但没有填地址段本身。` }
    if (ports) {
      const list: string[] = []
      for (const part of ports.split(/[,，\s]+/)) {
        if (!part) continue
        if (!/^\d+$/.test(part) || Number(part) < 1 || Number(part) > 65535) {
          return { problem: `地址段 ${i + 1}：端口「${part}」不是 1-65535 的数字。` }
        }
        list.push(part)
      }
      seeds.push({ kind: row.kind, value, ...(list.length > 0 ? { ports: list } : {}) })
    } else {
      seeds.push({ kind: row.kind, value })
    }
  }
  return seeds.length > 0 ? { seeds } : {}
}
