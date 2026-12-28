'use client'

import { Fragment, useMemo, useState, useTransition, type ReactNode } from 'react'
import Link from 'next/link'
import { archiveProduct, restoreProduct } from './actions'

export type InventoryRow = {
  id:                  string
  name:                string
  product_line:        string | null
  archived:            boolean
  archived_at:         string | null
  asin:                string | null
  fba_qty:             number
  awd_qty:             number
  g10_qty:             number
  total_qty:           number
  avg_90_day_sales:    number
  days_remaining:      number | null
  low_stock_threshold: number
  status:              'oos' | 'low' | 'ok'
  snapshot_date:       string | null
}

type StatusFilter = 'all' | 'oos' | 'low' | 'ok' | 'archived'

// ─── Grouping tree ────────────────────────────────────────────────────────────

type Leaf = { row: InventoryRow; label: string }

type Node = {
  key:      string
  label:    string
  children: Node[]
  leaves:   Leaf[]          // products sitting directly under this node
  all:      InventoryRow[]  // every product beneath this node (true totals)
}

type Placed = { row: InventoryRow; levels: string[]; leaf: string }

const SIZE_ORDER = ['XXS', 'XS', 'S', 'M', 'L', 'XL', 'XXL', 'XXXL']
const SIZE_RE    = /^(XXS|XS|S|M|L|XL|XXL|XXXL)$/i
const sizeRank   = (s: string) => {
  const i = SIZE_ORDER.indexOf(s.toUpperCase())
  return i === -1 ? 999 : i
}

const afterDash = (name: string) => {
  const i = name.indexOf(' - ')
  return i === -1 ? name : name.slice(i + 3)
}

// "128oz Battle Bottle - Betsy" under line "128oz Battle Bottle" shows just "Betsy".
function variantLabel(row: InventoryRow) {
  const i = row.name.indexOf(' - ')
  if (i === -1) return row.name
  const norm = (s: string) => s.toLowerCase().replace(/s$/, '')
  return norm(row.name.slice(0, i)) === norm(row.product_line ?? '') ? row.name.slice(i + 3) : row.name
}

// Decides where a product sits under its product line.
function place(row: InventoryRow): Placed {
  const line = (row.product_line ?? '').toLowerCase()

  // Belts and knee sleeves: Design > Color > Size
  if (line === 'assault belt' || line === 'recon belt' || line === 'knee sleeves') {
    const tokens = afterDash(row.name).trim().split(/\s+/)
    const size   = SIZE_RE.test(tokens[tokens.length - 1]) ? tokens.pop()! : ''
    const color  = tokens.length > 1 ? tokens.pop()! : ''
    const design = tokens.join(' ') || color
    return {
      row,
      levels: color ? [design, color] : [design],
      leaf:   size || afterDash(row.name),
    }
  }

  // Wrist straps: Material > Design
  if (line === 'wrist straps') {
    const i        = row.name.indexOf(' - ')
    const head     = i === -1 ? '' : row.name.slice(0, i)
    const material = head.replace(/wrist straps?/i, '').trim() || 'Other'
    return { row, levels: [material], leaf: afterDash(row.name) }
  }

  return { row, levels: [], leaf: variantLabel(row) }
}

function buildLevel(items: Placed[], depth: number, parentKey: string) {
  const byLabel = new Map<string, Placed[]>()
  const leaves: Leaf[] = []

  for (const it of items) {
    const label = it.levels[depth]
    if (label === undefined) {
      leaves.push({ row: it.row, label: it.leaf })
    } else {
      const bucket = byLabel.get(label)
      if (bucket) bucket.push(it)
      else byLabel.set(label, [it])
    }
  }
  leaves.sort((a, b) => sizeRank(a.label) - sizeRank(b.label))

  const children: Node[] = []
  for (const [label, group] of byLabel) {
    const key = `${parentKey}›${label}`
    const sub = buildLevel(group, depth + 1, key)
    let node: Node = { key, label, children: sub.children, leaves: sub.leaves, all: group.map(g => g.row) }

    // A level with a single child and nothing else adds a click and no information:
    // fold it into one row ("FAFO" + "Black" becomes "FAFO Black").
    while (node.leaves.length === 0 && node.children.length === 1) {
      const only = node.children[0]
      node = { ...only, label: `${node.label} ${only.label}` }
    }
    children.push(node)
  }
  return { children, leaves }
}

function buildForest(pool: InventoryRow[]): Node[] {
  const byLine = new Map<string, InventoryRow[]>()
  for (const r of pool) {
    const line = r.product_line ?? r.name
    const bucket = byLine.get(line)
    if (bucket) bucket.push(r)
    else byLine.set(line, [r])
  }
  return Array.from(byLine, ([line, rows]) => {
    const sub = buildLevel(rows.map(place), 0, line)
    return { key: line, label: line, children: sub.children, leaves: sub.leaves, all: rows }
  })
}

function matches(r: InventoryRow, status: StatusFilter, query: string) {
  const q = query.trim().toLowerCase()
  const okStatus = status === 'all' || status === 'archived' || r.status === status
  const okSearch = !q || r.name.toLowerCase().includes(q) || (r.product_line ?? '').toLowerCase().includes(q)
  return okStatus && okSearch
}

function openKeysFor(nodes: Node[], visible: Set<string>, into: Set<string>) {
  for (const n of nodes) {
    if (n.all.some(r => visible.has(r.id))) {
      into.add(n.key)
      openKeysFor(n.children, visible, into)
    }
  }
}

// ─── Presentation helpers ─────────────────────────────────────────────────────

const STATUS_LABEL: Record<string, string> = {
  oos: 'Out of Stock',
  low: 'Low Stock',
  ok:  'In Stock',
}

const STATUS_CLASS: Record<string, string> = {
  oos: 'bg-red-900/40 text-red-400 border border-red-800',
  low: 'bg-amber-900/40 text-amber-400 border border-amber-800',
  ok:  'bg-green-900/40 text-green-400 border border-green-800',
}

function StatusBadge({ status }: { status: string }) {
  return (
    <span className={`px-2 py-0.5 rounded text-xs font-medium ${STATUS_CLASS[status]}`}>
      {STATUS_LABEL[status]}
    </span>
  )
}

function daysClass(days: number | null, threshold: number) {
  if (days === null) return 'text-gray-600'
  if (days < 30)     return 'text-red-400'
  if (days < threshold) return 'text-amber-400'
  return 'text-gray-300'
}

function Location({ label, value }: { label: string; value: number }) {
  return (
    <div>
      <div className="text-gray-500 text-xs uppercase tracking-wide mb-1">{label}</div>
      <div className="font-mono text-white text-lg">{value.toLocaleString()}</div>
    </div>
  )
}

const indent = (depth: number) => ({ paddingLeft: 16 + depth * 20 })

// ─── Table ────────────────────────────────────────────────────────────────────

export default function InventoryTable({ rows: initialRows }: { rows: InventoryRow[] }) {
  const [rows,         setRows]         = useState(initialRows)
  const [openGroups,   setOpenGroups]   = useState<Set<string>>(new Set())
  const [openRows,     setOpenRows]     = useState<Set<string>>(new Set())
  const [showDays,     setShowDays]     = useState(true)
  const [showSales,    setShowSales]    = useState(false)
  const [filterStatus, setFilterStatus] = useState<StatusFilter>('all')
  const [search,       setSearch]       = useState('')
  const [busyId,       setBusyId]       = useState<string | null>(null)
  const [errorMsg,     setErrorMsg]     = useState('')
  const [, startTransition] = useTransition()

  const activeRows   = useMemo(() => rows.filter(r => !r.archived), [rows])
  const archivedRows = useMemo(() => rows.filter(r =>  r.archived), [rows])
  const isArchivedView = filterStatus === 'archived'

  const counts = useMemo(() => ({
    oos: activeRows.filter(r => r.status === 'oos').length,
    low: activeRows.filter(r => r.status === 'low').length,
    ok:  activeRows.filter(r => r.status === 'ok').length,
  }), [activeRows])

  const forest = useMemo(
    () => buildForest(isArchivedView ? archivedRows : activeRows),
    [isArchivedView, archivedRows, activeRows],
  )

  const visibleIds = useMemo(() => {
    const pool = isArchivedView ? archivedRows : activeRows
    return new Set(pool.filter(r => matches(r, filterStatus, search)).map(r => r.id))
  }, [isArchivedView, archivedRows, activeRows, filterStatus, search])

  const hasVisible = (n: Node) => n.all.some(r => visibleIds.has(r.id))

  // Narrowing the list opens the matching branches so the results are visible.
  function applyFilter(nextStatus: StatusFilter, nextSearch: string) {
    setFilterStatus(nextStatus)
    setSearch(nextSearch)
    setOpenGroups(new Set())
    setOpenRows(new Set())
    if (nextStatus === 'all' && !nextSearch.trim()) return

    const pool    = nextStatus === 'archived' ? archivedRows : activeRows
    const visible = new Set(pool.filter(r => matches(r, nextStatus, nextSearch)).map(r => r.id))
    const open    = new Set<string>()
    openKeysFor(buildForest(pool), visible, open)
    setOpenGroups(open)
  }

  function toggle(set: Set<string>, setter: (s: Set<string>) => void, key: string) {
    const next = new Set(set)
    next.has(key) ? next.delete(key) : next.add(key)
    setter(next)
  }

  function handleArchive(row: InventoryRow) {
    const ok = window.confirm(
      `Archive "${row.name}"?\n\n` +
      'It will be removed from active inventory, the daily syncs, the daily Slack report, and the PO form. ' +
      'You can restore it later from the Archived tab.'
    )
    if (!ok) return
    setErrorMsg('')
    setBusyId(row.id)
    startTransition(async () => {
      try {
        await archiveProduct(row.id)
        setRows(prev => prev.map(r => r.id === row.id
          ? { ...r, archived: true, archived_at: new Date().toISOString().slice(0, 10) }
          : r))
      } catch (err) {
        setErrorMsg(err instanceof Error ? err.message : String(err))
      } finally {
        setBusyId(null)
      }
    })
  }

  function handleRestore(row: InventoryRow) {
    setErrorMsg('')
    setBusyId(row.id)
    startTransition(async () => {
      try {
        await restoreProduct(row.id)
        setRows(prev => prev.map(r => r.id === row.id ? { ...r, archived: false, archived_at: null } : r))
      } catch (err) {
        setErrorMsg(err instanceof Error ? err.message : String(err))
      } finally {
        setBusyId(null)
      }
    })
  }

  const chipClass = (active: boolean) =>
    `px-3 py-1 rounded text-xs font-medium transition-colors ${
      active
        ? 'bg-gray-700 text-white'
        : 'bg-gray-900 border border-gray-800 text-gray-400 hover:text-white'
    }`

  const toggleClass = (on: boolean) =>
    `px-3 py-1 rounded text-xs font-medium border transition-colors ${
      on
        ? 'bg-gray-700 border-gray-600 text-white'
        : 'bg-gray-900 border-gray-800 text-gray-400 hover:text-white'
    }`

  // One product row (a leaf in the tree)
  function renderProduct(row: InventoryRow, label: string, depth: number): ReactNode {
    const isOpen = openRows.has(row.id)
    const busy   = busyId === row.id
    return (
      <Fragment key={row.id}>
        <tr
          onClick={() => toggle(openRows, setOpenRows, row.id)}
          className="border-b border-gray-800/60 hover:bg-gray-800/30 cursor-pointer transition-colors"
        >
          <td className="py-2.5 pr-2 text-gray-500 w-6" style={indent(depth)}>
            <span className={`inline-block transition-transform text-[10px] ${isOpen ? 'rotate-90' : ''}`}>▶</span>
          </td>

          <td className="px-4 py-2.5">
            <div className={`text-white ${depth > 0 ? 'text-[13px]' : 'font-medium'}`}>{label}</div>
            {isArchivedView && row.archived_at && (
              <div className="text-xs text-gray-500 mt-0.5">Archived {row.archived_at}</div>
            )}
          </td>

          <td className="px-4 py-2.5 text-right font-mono text-white">{row.total_qty.toLocaleString()}</td>

          <td className="px-4 py-2.5">
            {!isArchivedView && <StatusBadge status={row.status} />}
          </td>

          {showDays && (
            <td className="px-4 py-2.5 text-right font-mono">
              <span className={daysClass(row.days_remaining, row.low_stock_threshold)}>
                {row.days_remaining !== null ? `${row.days_remaining}d` : '—'}
              </span>
            </td>
          )}

          {showSales && (
            <td className="px-4 py-2.5 text-right font-mono text-gray-300">
              {row.avg_90_day_sales > 0
                ? row.avg_90_day_sales.toLocaleString(undefined, { maximumFractionDigits: 0 })
                : <span className="text-gray-600">—</span>}
            </td>
          )}

          <td className="px-4 py-2.5 text-right" onClick={e => e.stopPropagation()}>
            <div className="flex items-center justify-end gap-2">
              {isArchivedView ? (
                <button
                  onClick={() => handleRestore(row)}
                  disabled={busy}
                  className="px-3 py-1 rounded text-xs bg-gray-800 border border-gray-700 text-gray-300 hover:text-white hover:border-gray-600 disabled:opacity-50 transition-colors whitespace-nowrap"
                >
                  {busy ? 'Restoring…' : 'Restore'}
                </button>
              ) : (
                <>
                  <Link
                    href={`/orders/new?asin=${row.asin ?? ''}`}
                    className="px-3 py-1 rounded text-xs bg-gray-800 border border-gray-700 text-gray-300 hover:text-white hover:border-gray-600 transition-colors whitespace-nowrap"
                  >
                    Create PO
                  </Link>
                  {row.status === 'oos' && (
                    <button
                      onClick={() => handleArchive(row)}
                      disabled={busy}
                      title="Phase out this item and remove it from the active system"
                      className="px-3 py-1 rounded text-xs bg-gray-900 border border-red-900/70 text-red-400 hover:bg-red-900/30 disabled:opacity-50 transition-colors whitespace-nowrap"
                    >
                      {busy ? 'Archiving…' : 'Archive'}
                    </button>
                  )}
                </>
              )}
            </div>
          </td>
        </tr>

        {isOpen && (
          <tr className="border-b border-gray-800/60 bg-gray-800/20">
            <td />
            <td colSpan={10} className="px-4 py-3" style={indent(depth)}>
              <div className="flex gap-8 text-sm">
                <Location label="FBA" value={row.fba_qty} />
                <Location label="AWD" value={row.awd_qty} />
                <Location label="G10" value={row.g10_qty} />
                {row.snapshot_date && (
                  <div className="ml-auto self-end text-xs text-gray-600">Snapshot: {row.snapshot_date}</div>
                )}
              </div>
            </td>
          </tr>
        )}
      </Fragment>
    )
  }

  // A parent row (product line, design, color, material...) and its descendants
  function renderNode(node: Node, depth: number): ReactNode {
    if (!hasVisible(node)) return null

    // A product line with a single product has nothing to nest.
    if (depth === 0 && node.all.length === 1) {
      return renderProduct(node.all[0], node.all[0].name, 0)
    }

    const isOpen    = openGroups.has(node.key)
    const total     = node.all.reduce((s, r) => s + r.total_qty, 0)
    const sales     = node.all.reduce((s, r) => s + r.avg_90_day_sales, 0)
    const days      = sales > 0 ? Math.round(total / (sales / 90)) : null
    const oosCount  = node.all.filter(r => r.status === 'oos').length
    const lowCount  = node.all.filter(r => r.status === 'low').length
    const threshold = Math.min(...node.all.map(r => r.low_stock_threshold))

    return (
      <Fragment key={node.key}>
        <tr
          onClick={() => toggle(openGroups, setOpenGroups, node.key)}
          className={`border-b border-gray-800 hover:bg-gray-800/50 cursor-pointer transition-colors ${
            depth === 0 ? 'bg-gray-800/30' : 'bg-gray-800/15'
          }`}
        >
          <td className="py-3 pr-2 text-gray-400 w-6" style={indent(depth)}>
            <span className={`inline-block transition-transform text-xs ${isOpen ? 'rotate-90' : ''}`}>▶</span>
          </td>
          <td className="px-4 py-3">
            <span className={`text-white ${depth === 0 ? 'font-semibold' : 'font-medium text-[13px]'}`}>{node.label}</span>
            <span className="text-xs text-gray-500 ml-2">
              {node.all.length} {depth === 0 ? 'variants' : 'items'}
            </span>
          </td>
          <td className="px-4 py-3 text-right font-mono font-semibold text-white">{total.toLocaleString()}</td>
          <td className="px-4 py-3">
            {!isArchivedView && (
              <div className="flex gap-1.5 flex-wrap">
                {oosCount > 0 && (
                  <span className={`px-2 py-0.5 rounded text-xs font-medium ${STATUS_CLASS.oos}`}>{oosCount} out</span>
                )}
                {lowCount > 0 && (
                  <span className={`px-2 py-0.5 rounded text-xs font-medium ${STATUS_CLASS.low}`}>{lowCount} low</span>
                )}
                {oosCount === 0 && lowCount === 0 && <StatusBadge status="ok" />}
              </div>
            )}
          </td>
          {showDays && (
            <td className="px-4 py-3 text-right font-mono">
              <span className={daysClass(days, threshold)}>{days !== null ? `${days}d` : '—'}</span>
            </td>
          )}
          {showSales && (
            <td className="px-4 py-3 text-right font-mono text-gray-300">
              {sales > 0 ? sales.toLocaleString(undefined, { maximumFractionDigits: 0 }) : <span className="text-gray-600">—</span>}
            </td>
          )}
          <td />
        </tr>

        {isOpen && node.children.map(c => renderNode(c, depth + 1))}
        {isOpen && node.leaves
          .filter(l => visibleIds.has(l.row.id))
          .map(l => renderProduct(l.row, l.label, depth + 1))}
      </Fragment>
    )
  }

  const anyVisible = forest.some(hasVisible)

  return (
    <div className="flex flex-col gap-3 min-h-0 flex-1 overflow-hidden">

      {/* Filters */}
      <div className="shrink-0 flex items-center gap-2 flex-wrap">
        <button onClick={() => applyFilter('all', search)} className={chipClass(filterStatus === 'all')}>
          All ({activeRows.length})
        </button>
        <button onClick={() => applyFilter('oos', search)} className={chipClass(filterStatus === 'oos')}>
          Out of Stock ({counts.oos})
        </button>
        <button onClick={() => applyFilter('low', search)} className={chipClass(filterStatus === 'low')}>
          Low Stock ({counts.low})
        </button>
        <button onClick={() => applyFilter('ok', search)} className={chipClass(filterStatus === 'ok')}>
          In Stock ({counts.ok})
        </button>
        <button onClick={() => applyFilter('archived', search)} className={chipClass(filterStatus === 'archived')}>
          Archived ({archivedRows.length})
        </button>

        <div className="flex-1" />

        <button onClick={() => setShowDays(v => !v)}  className={toggleClass(showDays)}>Days Remaining</button>
        <button onClick={() => setShowSales(v => !v)} className={toggleClass(showSales)}>Avg 90-Day Sales</button>

        <input
          type="text"
          placeholder="Search products..."
          value={search}
          onChange={e => applyFilter(filterStatus, e.target.value)}
          className="bg-gray-900 border border-gray-800 rounded px-3 py-1 text-sm text-white placeholder-gray-600 focus:outline-none focus:border-gray-600 w-48"
        />
      </div>

      {errorMsg && <p className="shrink-0 text-sm text-red-400">{errorMsg}</p>}

      {/* Table */}
      <div className="flex-1 overflow-auto rounded-xl border border-gray-800 bg-gray-900">
        <table className="w-full text-sm border-collapse">
          <thead>
            <tr className="border-b border-gray-800 text-gray-400 text-xs uppercase tracking-wide sticky top-0 bg-gray-900 z-10">
              <th className="text-left px-4 py-3 w-6" />
              <th className="text-left px-4 py-3">Product</th>
              <th className="text-right px-4 py-3">Total On Hand</th>
              <th className="text-left px-4 py-3">{isArchivedView ? '' : 'Status'}</th>
              {showDays  && <th className="text-right px-4 py-3">Days Left</th>}
              {showSales && <th className="text-right px-4 py-3">90-Day Sales</th>}
              <th className="text-right px-4 py-3" />
            </tr>
          </thead>
          <tbody>
            {!anyVisible && (
              <tr>
                <td colSpan={10} className="text-center py-16 text-gray-500">
                  {isArchivedView ? 'Nothing has been archived yet.' : 'No products match your filter.'}
                </td>
              </tr>
            )}
            {forest.map(n => renderNode(n, 0))}
          </tbody>
        </table>
      </div>
    </div>
  )
}
