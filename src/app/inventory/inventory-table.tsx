'use client'

import { Fragment, useMemo, useState, useTransition } from 'react'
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

type Group = {
  line:     string
  all:      InventoryRow[]   // every product in the line (for true totals)
  visible:  InventoryRow[]   // products matching the current filter
}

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

function variantLabel(row: InventoryRow) {
  const prefix = `${row.product_line} - `
  return row.product_line && row.name.startsWith(prefix) ? row.name.slice(prefix.length) : row.name
}

function daysClass(days: number | null, threshold: number) {
  if (days === null) return 'text-gray-600'
  if (days < 30)     return 'text-red-400'
  if (days < threshold) return 'text-amber-400'
  return 'text-gray-300'
}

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

  const counts = useMemo(() => ({
    oos: activeRows.filter(r => r.status === 'oos').length,
    low: activeRows.filter(r => r.status === 'low').length,
    ok:  activeRows.filter(r => r.status === 'ok').length,
  }), [activeRows])

  const groups: Group[] = useMemo(() => {
    const pool = filterStatus === 'archived' ? archivedRows : activeRows
    const q    = search.trim().toLowerCase()
    const map  = new Map<string, Group>()

    for (const r of pool) {
      const line = r.product_line ?? r.name
      if (!map.has(line)) map.set(line, { line, all: [], visible: [] })
      const g = map.get(line)!
      g.all.push(r)

      const matchStatus = filterStatus === 'all' || filterStatus === 'archived' || r.status === filterStatus
      const matchSearch = !q || r.name.toLowerCase().includes(q) || line.toLowerCase().includes(q)
      if (matchStatus && matchSearch) g.visible.push(r)
    }
    return Array.from(map.values()).filter(g => g.visible.length > 0)
  }, [activeRows, archivedRows, filterStatus, search])

  // When a filter or search narrows the list, open the matching groups so results are visible.
  function applyFilter(nextStatus: StatusFilter, nextSearch: string) {
    setFilterStatus(nextStatus)
    setSearch(nextSearch)
    setOpenGroups(new Set())
    setOpenRows(new Set())
    if (nextStatus === 'all' && !nextSearch.trim()) return

    const pool = nextStatus === 'archived' ? archivedRows : activeRows
    const q    = nextSearch.trim().toLowerCase()
    const open = new Set<string>()
    for (const r of pool) {
      const line = r.product_line ?? r.name
      const matchStatus = nextStatus === 'all' || nextStatus === 'archived' || r.status === nextStatus
      const matchSearch = !q || r.name.toLowerCase().includes(q) || line.toLowerCase().includes(q)
      if (matchStatus && matchSearch) open.add(line)
    }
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

  const isArchivedView = filterStatus === 'archived'

  function renderChild(row: InventoryRow, nested: boolean) {
    const isOpen = openRows.has(row.id)
    const busy   = busyId === row.id
    return (
      <Fragment key={row.id}>
        <tr
          onClick={() => toggle(openRows, setOpenRows, row.id)}
          className="border-b border-gray-800/60 hover:bg-gray-800/30 cursor-pointer transition-colors"
        >
          <td className={`px-4 py-2.5 text-gray-500 w-6 ${nested ? 'pl-9' : ''}`}>
            <span className={`inline-block transition-transform text-[10px] ${isOpen ? 'rotate-90' : ''}`}>▶</span>
          </td>

          <td className="px-4 py-2.5">
            <div className={`text-white ${nested ? 'text-[13px]' : 'font-medium'}`}>
              {nested ? variantLabel(row) : row.name}
            </div>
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
            <td colSpan={10} className={`px-4 py-3 ${nested ? 'pl-9' : ''}`}>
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
            {groups.length === 0 && (
              <tr>
                <td colSpan={10} className="text-center py-16 text-gray-500">
                  {isArchivedView ? 'Nothing has been archived yet.' : 'No products match your filter.'}
                </td>
              </tr>
            )}

            {groups.map(g => {
              // A line with a single product has nothing to nest.
              if (g.all.length === 1) return renderChild(g.visible[0], false)

              const isOpen    = openGroups.has(g.line)
              const total     = g.all.reduce((s, r) => s + r.total_qty, 0)
              const sales     = g.all.reduce((s, r) => s + r.avg_90_day_sales, 0)
              const daily     = sales / 90
              const days      = daily > 0 ? Math.round(total / daily) : null
              const oosCount  = g.all.filter(r => r.status === 'oos').length
              const lowCount  = g.all.filter(r => r.status === 'low').length
              const threshold = Math.min(...g.all.map(r => r.low_stock_threshold))

              return (
                <Fragment key={g.line}>
                  <tr
                    onClick={() => toggle(openGroups, setOpenGroups, g.line)}
                    className="border-b border-gray-800 bg-gray-800/30 hover:bg-gray-800/50 cursor-pointer transition-colors"
                  >
                    <td className="px-4 py-3 text-gray-400 w-6">
                      <span className={`inline-block transition-transform text-xs ${isOpen ? 'rotate-90' : ''}`}>▶</span>
                    </td>
                    <td className="px-4 py-3">
                      <span className="font-semibold text-white">{g.line}</span>
                      <span className="text-xs text-gray-500 ml-2">
                        {g.all.length} variants
                      </span>
                    </td>
                    <td className="px-4 py-3 text-right font-mono font-semibold text-white">
                      {total.toLocaleString()}
                    </td>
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

                  {isOpen && g.visible.map(r => renderChild(r, true))}
                </Fragment>
              )
            })}
          </tbody>
        </table>
      </div>
    </div>
  )
}

function Location({ label, value }: { label: string; value: number }) {
  return (
    <div>
      <div className="text-gray-500 text-xs uppercase tracking-wide mb-1">{label}</div>
      <div className="font-mono text-white text-lg">{value.toLocaleString()}</div>
    </div>
  )
}
