import { createClient } from '@/lib/supabase/server'
import { redirect }     from 'next/navigation'
import Nav              from '@/components/nav'
import InventoryTable   from './inventory-table'

export default async function InventoryPage() {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) redirect('/login')

  // Latest snapshot date
  const { data: latestRow } = await supabase
    .from('inventory_snapshots')
    .select('snapshot_date')
    .order('snapshot_date', { ascending: false })
    .limit(1)
    .single()

  const latestDate = latestRow?.snapshot_date ?? null

  // Products + their latest snapshot
  const { data: products, error } = await supabase
    .from('products')
    .select(`
      id, asin, name, product_line,
      avg_90_day_sales, low_stock_threshold, is_active, archived_at
    `)
    .or('is_active.eq.true,archived_at.not.is.null')
    .order('product_line', { ascending: true })
    .order('name',         { ascending: true })

  if (error) {
    return (
      <div className="min-h-screen flex flex-col">
        <Nav current="/inventory" />
        <main className="flex-1 p-8">
          <p className="text-red-400">Failed to load products: {error.message}</p>
          <p className="text-gray-500 text-sm mt-2">
            Make sure you have run <code className="text-gray-400">supabase/migrations/005_archive_and_fob_cost.sql</code> in your Supabase SQL Editor.
          </p>
        </main>
      </div>
    )
  }

  // Latest snapshot for each product
  const { data: snapshots } = latestDate
    ? await supabase
        .from('inventory_snapshots')
        .select('product_id, fba_qty, awd_qty, g10_qty, snapshot_date')
        .eq('snapshot_date', latestDate)
    : { data: [] }

  const snapshotMap = new Map(
    (snapshots ?? []).map(s => [s.product_id, s])
  )

  const rows = (products ?? []).map(p => {
    const snap    = snapshotMap.get(p.id)
    const fba     = snap?.fba_qty ?? 0
    const awd     = snap?.awd_qty ?? 0
    const g10     = snap?.g10_qty ?? 0
    const total   = fba + awd + g10
    const dailyRate = p.avg_90_day_sales ? p.avg_90_day_sales / 90 : 0
    const daysLeft  = dailyRate > 0 ? Math.round(total / dailyRate) : null
    const threshold = p.low_stock_threshold ?? 60

    const status: 'oos' | 'low' | 'ok' =
      total === 0          ? 'oos' :
      daysLeft !== null && daysLeft < threshold ? 'low' : 'ok'

    return {
      id:          p.id,
      name:        p.name,
      product_line: p.product_line,
      archived:    !!p.archived_at,
      archived_at: p.archived_at ? String(p.archived_at).slice(0, 10) : null,
      asin:        p.asin,
      fba_qty:     fba,
      awd_qty:     awd,
      g10_qty:     g10,
      total_qty:   total,
      avg_90_day_sales: p.avg_90_day_sales ?? 0,
      days_remaining:   daysLeft,
      low_stock_threshold: threshold,
      status,
      snapshot_date: snap?.snapshot_date ?? latestDate,
    }
  })

  return (
    <div className="h-screen flex flex-col overflow-hidden">
      <Nav current="/inventory" />
      <main className="flex-1 min-h-0 flex flex-col px-6 pt-5 pb-4 gap-4 overflow-hidden">
        <div className="shrink-0 flex items-end justify-between">
          <div>
            <h1 className="text-2xl font-bold">Inventory</h1>
            <p className="text-gray-400 text-sm mt-1">
              {rows.filter(r => !r.archived).length} active products
              {latestDate && (
                <> · Last synced <span className="text-gray-300">{latestDate}</span></>
              )}
            </p>
          </div>
        </div>
        <InventoryTable rows={rows} />
      </main>
    </div>
  )
}
