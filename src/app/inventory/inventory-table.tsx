'use client'

import { useState, useMemo } from 'react'
import Link from 'next/link'

export type InventoryRow = {
  id:                  string
  name:                string
  product_line:        string | null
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

export default function InventoryTable({ rows }: { rows: InventoryRow[] }) {
  const [expanded,     setExpanded]     = useState<Set<string>>(new Set())
  const [showDays,     setShowDays]     = useState(true)
  const [showSales,    setShowSales]    = useState(false)
  const [filterStatus, setFilterStatus] = useState<'all' | 'oos' | 'low' | 'ok'>('all')
  const [search,       setSearch]       = useState('')

  const filtered = useMemo(() => {
    return rows.filter(r => {
      if (filterStatus !== 'all' && r.status !== filterStatus) return false
      if (search && !r.name.toLowerCase().includes(search.toLowerCase()) &&
          !(r.product_line ?? '').toLowerCase().includes(search.toLowerCase())) return false
      return true
    })
  }, [rows, filterStatus, search])

  const counts = useMemo(() => ({
    oos: rows.filter(r => r.status === 'oos').length,
    low: rows.filter(r => r.status === 'low').length,
    ok:  rows.filter(r => r.status === 'ok').length,
  }), [rows])

  function toggleExpand(id: string) {
    setExpanded(prev => {
      const next = new Set(prev)
      next.has(id) ? next.delete(id) : next.add(id)
      return next
    })
  }

  return (
    <div className="flex flex-col gap-3 min-h-0 flex-1 overflow-hidden">

      {/* Summary chips */}
      <div className="shrink-0 flex items-center gap-2 flex-wrap">
        {(['all', 'oos', 'low', 'ok'] as const).map(s => (
          <button
            key={s}
            onClick={() => setFilterStatus(s)}
            className={`px-3 py-1 rounded text-xs font-medium transition-colors ${
              filterStatus === s
                ? 'bg-gray-700 text-white'
                : 'bg-gray-900 border border-gray-800 text-gray-400 hover:text-white'
            }`}
          >
            {s === 'all'  ? `All (${rows.length})` :
             s === 'oos'  ? `Out of Stock (${counts.oos})` :
             s === 'low'  ? `Low Stock (${counts.low})` :
                            `In Stock (${counts.ok})`}
          </button>
        ))}

        {/* Spacer */}
        <div className="flex-1" />

        {/* Toggles */}
        <button
          onClick={() => setShowDays(v => !v)}
          className={`px-3 py-1 rounded text-xs font-medium border transition-colors ${
            showDays
              ? 'bg-gray-700 border-gray-600 text-white'
              : 'bg-gray-900 border-gray-800 text-gray-400 hover:text-white'
          }`}
        >
          Days Remaining
        </button>
        <button
          onClick={() => setShowSales(v => !v)}
          className={`px-3 py-1 rounded text-xs font-medium border transition-colors ${
            showSales
              ? 'bg-gray-700 border-gray-600 text-white'
              : 'bg-gray-900 border-gray-800 text-gray-400 hover:text-white'
          }`}
        >
          Avg 90-Day Sales
        </button>

        {/* Search */}
        <input
          type="text"
          placeholder="Search products..."
          value={search}
          onChange={e => setSearch(e.target.value)}
          className="bg-gray-900 border border-gray-800 rounded px-3 py-1 text-sm text-white placeholder-gray-600 focus:outline-none focus:border-gray-600 w-48"
        />
      </div>

      {/* Table */}
      <div className="flex-1 overflow-auto rounded-xl border border-gray-800 bg-gray-900">
        <table className="w-full text-sm border-collapse">
          <thead>
            <tr className="border-b border-gray-800 text-gray-400 text-xs uppercase tracking-wide sticky top-0 bg-gray-900 z-10">
              <th className="text-left px-4 py-3 w-6" />
              <th className="text-left px-4 py-3">Product</th>
              <th className="text-right px-4 py-3">Total On Hand</th>
              <th className="text-left px-4 py-3">Status</th>
              {showDays  && <th className="text-right px-4 py-3">Days Left</th>}
              {showSales && <th className="text-right px-4 py-3">90-Day Sales</th>}
              <th className="text-right px-4 py-3" />
            </tr>
          </thead>
          <tbody>
            {filtered.length === 0 && (
              <tr>
                <td colSpan={10} className="text-center py-16 text-gray-500">
                  No products match your filter.
                </td>
              </tr>
            )}
            {filtered.map(row => {
              const isOpen = expanded.has(row.id)
              return (
                <>
                  <tr
                    key={row.id}
                    onClick={() => toggleExpand(row.id)}
                    className="border-b border-gray-800/60 hover:bg-gray-800/30 cursor-pointer transition-colors"
                  >
                    {/* Expand chevron */}
                    <td className="px-4 py-3 text-gray-500 w-6">
                      <span className={`inline-block transition-transform text-xs ${isOpen ? 'rotate-90' : ''}`}>▶</span>
                    </td>

                    {/* Name */}
                    <td className="px-4 py-3">
                      <div className="font-medium text-white">{row.name}</div>
                      {row.product_line && (
                        <div className="text-xs text-gray-500 mt-0.5">{row.product_line}</div>
                      )}
                    </td>

                    {/* Total */}
                    <td className="px-4 py-3 text-right font-mono font-medium text-white">
                      {row.total_qty.toLocaleString()}
                    </td>

                    {/* Status */}
                    <td className="px-4 py-3">
                      <StatusBadge status={row.status} />
                    </td>

                    {/* Days remaining */}
                    {showDays && (
                      <td className="px-4 py-3 text-right font-mono">
                        {row.days_remaining !== null ? (
                          <span className={
                            row.days_remaining < 30  ? 'text-red-400'   :
                            row.days_remaining < row.low_stock_threshold ? 'text-amber-400' :
                            'text-gray-300'
                          }>
                            {row.days_remaining}d
                          </span>
                        ) : (
                          <span className="text-gray-600">—</span>
                        )}
                      </td>
                    )}

                    {/* Avg sales */}
                    {showSales && (
                      <td className="px-4 py-3 text-right font-mono text-gray-300">
                        {row.avg_90_day_sales > 0
                          ? row.avg_90_day_sales.toLocaleString(undefined, { maximumFractionDigits: 0 })
                          : <span className="text-gray-600">—</span>
                        }
                      </td>
                    )}

                    {/* Actions */}
                    <td className="px-4 py-3 text-right" onClick={e => e.stopPropagation()}>
                      <Link
                        href={`/orders/new?asin=${row.asin ?? ''}`}
                        className="px-3 py-1 rounded text-xs bg-gray-800 border border-gray-700 text-gray-300 hover:text-white hover:border-gray-600 transition-colors whitespace-nowrap"
                      >
                        Create PO
                      </Link>
                    </td>
                  </tr>

                  {/* Expanded row */}
                  {isOpen && (
                    <tr key={`${row.id}-expand`} className="border-b border-gray-800/60 bg-gray-800/20">
                      <td />
                      <td colSpan={10} className="px-4 py-4">
                        <div className="flex gap-8 text-sm">
                          <div>
                            <div className="text-gray-500 text-xs uppercase tracking-wide mb-1">FBA</div>
                            <div className="font-mono text-white text-lg">{row.fba_qty.toLocaleString()}</div>
                          </div>
                          <div>
                            <div className="text-gray-500 text-xs uppercase tracking-wide mb-1">AWD</div>
                            <div className="font-mono text-white text-lg">{row.awd_qty.toLocaleString()}</div>
                          </div>
                          <div>
                            <div className="text-gray-500 text-xs uppercase tracking-wide mb-1">G10</div>
                            <div className="font-mono text-white text-lg">{row.g10_qty.toLocaleString()}</div>
                          </div>
                          {row.snapshot_date && (
                            <div className="ml-auto self-end text-xs text-gray-600">
                              Snapshot: {row.snapshot_date}
                            </div>
                          )}
                        </div>
                      </td>
                    </tr>
                  )}
                </>
              )
            })}
          </tbody>
        </table>
      </div>
    </div>
  )
}
