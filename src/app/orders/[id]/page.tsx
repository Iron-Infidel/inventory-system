import { createClient } from '@/lib/supabase/server'
import { redirect, notFound } from 'next/navigation'
import Link from 'next/link'
import Nav from '@/components/nav'
import POToolbar from './po-toolbar'
import type { POStatus } from './actions'

type Vendor = {
  name:          string
  address_line1: string | null
  address_line2: string | null
  city:          string | null
  country:       string | null
  contact_email: string | null
}

type Line = {
  line_number:      number | null
  manufacturer_sku: string | null
  description:      string | null
  qty:              number
  unit_price:       number
}

const statusColor: Record<string, string> = {
  draft:     'text-gray-300 bg-gray-800',
  sent:      'text-blue-300 bg-blue-900/40',
  confirmed: 'text-green-300 bg-green-900/40',
  cancelled: 'text-red-400 bg-red-900/30',
}

function fmt(n: number) {
  return n.toLocaleString('en-US', { style: 'currency', currency: 'USD' })
}

export default async function PODetailPage({
  params,
}: {
  params: Promise<{ id: string }>
}) {
  const { id } = await params
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) redirect('/login')

  const { data: po, error } = await supabase
    .from('purchase_orders')
    .select(`
      id, po_number, po_date, exw_date, ship_to, ship_via, fob, freight_forwarder,
      tax_amount, shipping_amount, other_amount, comments, status,
      manufacturer:manufacturers ( name, address_line1, address_line2, city, country, contact_email ),
      po_line_items ( line_number, manufacturer_sku, description, qty, unit_price )
    `)
    .eq('id', id)
    .single()

  if (error || !po) notFound()

  const vendor = po.manufacturer as unknown as Vendor | null
  const lines  = ([...(po.po_line_items as unknown as Line[] ?? [])])
    .sort((a, b) => (a.line_number ?? 0) - (b.line_number ?? 0))

  const subtotal  = lines.reduce((s, l) => s + (l.qty ?? 0) * (l.unit_price ?? 0), 0)
  const unitTotal = lines.reduce((s, l) => s + (l.qty ?? 0), 0)
  const total     = subtotal + (po.tax_amount ?? 0) + (po.shipping_amount ?? 0) + (po.other_amount ?? 0)
  const poLabel   = po.po_number || 'Draft'

  const mailto = vendor?.contact_email
    ? `mailto:${vendor.contact_email}?subject=${encodeURIComponent(`Purchase Order ${poLabel} - Iron Infidel Holdings`)}` +
      `&body=${encodeURIComponent(`Hello,\n\nPlease find attached Purchase Order ${poLabel}. Please confirm receipt and your production schedule.\n\nThank you,\nIron Infidel Holdings`)}`
    : null

  const td = 'border border-gray-300 px-2 py-1.5 text-xs text-gray-800'
  const th = 'border border-gray-300 px-2 py-1.5 text-[10px] font-bold uppercase tracking-wide text-gray-600 bg-gray-50'
  const label = 'text-[9px] font-bold uppercase tracking-widest text-gray-500'

  return (
    <div className="min-h-screen flex flex-col bg-gray-950">
      <style>{`@media print { header, .no-print { display: none !important } body, .print-clean { background: #fff !important } main { padding: 0 !important } }`}</style>
      <Nav current="/orders" />
      <main className="flex-1 px-6 py-6 print-clean">
        <div className="max-w-5xl mx-auto">

          <div className="no-print flex items-start justify-between gap-4 mb-4">
            <div>
              <Link href="/orders" className="text-xs text-gray-500 hover:text-gray-300 transition-colors">
                ← Order History
              </Link>
              <div className="flex items-center gap-3 mt-1">
                <h1 className="text-xl font-bold text-white">PO {poLabel}</h1>
                <span className={`px-2 py-0.5 rounded text-xs font-medium capitalize ${statusColor[po.status] ?? ''}`}>
                  {po.status}
                </span>
              </div>
            </div>
            <POToolbar id={po.id} status={po.status as POStatus} mailto={mailto} />
          </div>

          {/* ── PO Document ─────────────────────────────────────────── */}
          <div className="bg-white rounded-xl shadow-lg border border-gray-200 overflow-hidden print:shadow-none print:border-0 print:rounded-none">

            <div className="flex items-center justify-between px-6 pt-5 pb-2 border-b border-gray-200">
              <div>
                <p className="text-base font-bold text-gray-900 tracking-tight">Iron Infidel Holdings, Inc.</p>
                <p className="text-xs text-gray-500">30 N. Gould St., Ste R · Sheridan, WY 82801</p>
                <p className="text-xs text-gray-500">262.522.9876</p>
              </div>
              <h2 className="text-2xl font-extrabold tracking-widest text-gray-800 uppercase">Purchase Order</h2>
            </div>

            <div className="grid grid-cols-3 border-b border-gray-200">
              <div className="px-6 py-3 border-r border-gray-200">
                <p className={label}>Date</p>
                <p className="text-xs text-gray-800 mt-1">{po.po_date ?? '—'}</p>
              </div>
              <div className="px-6 py-3 border-r border-gray-200">
                <p className={label}>PO Number</p>
                <p className="text-xs text-gray-800 mt-1 font-mono">{po.po_number ?? '—'}</p>
              </div>
              <div className="px-6 py-3">
                <p className={label}>EXW Date</p>
                <p className="text-xs text-gray-800 mt-1">{po.exw_date ?? '—'}</p>
              </div>
            </div>

            <div className="grid grid-cols-2 border-b border-gray-200">
              <div className="px-6 py-4 border-r border-gray-200">
                <p className={`${label} mb-2`}>Vendor</p>
                {vendor ? (
                  <div className="text-xs text-gray-800 space-y-0.5">
                    <p className="font-semibold">{vendor.name}</p>
                    {vendor.address_line1 && <p>{vendor.address_line1}</p>}
                    {vendor.address_line2 && <p>{vendor.address_line2}</p>}
                    {(vendor.city || vendor.country) && (
                      <p>{[vendor.city, vendor.country].filter(Boolean).join(', ')}</p>
                    )}
                  </div>
                ) : <p className="text-xs text-gray-400">—</p>}
              </div>
              <div className="px-6 py-4">
                <p className={`${label} mb-2`}>Ship To (Consignee)</p>
                <p className="text-xs text-gray-800">{po.ship_to ?? '—'}</p>
                <div className="mt-3 p-2 bg-gray-50 rounded text-[10px] text-gray-500 leading-relaxed border border-gray-100">
                  Destinations TBD near completion of order. Iron Infidel Holdings, Inc. currently uses a Freight
                  Forwarder/Customs Broker for all US shipments. All goods should be palletized prior to loading
                  unless otherwise noted.
                </div>
              </div>
            </div>

            <div className="grid grid-cols-4 border-b border-gray-200 bg-gray-50">
              <div className="px-4 py-2 border-r border-gray-200">
                <p className={label}>Buyer</p>
                <p className="text-xs text-gray-800 mt-1">Iron Infidel Holdings, Inc.</p>
              </div>
              <div className="px-4 py-2 border-r border-gray-200">
                <p className={label}>Ship Via</p>
                <p className="text-xs text-gray-800 mt-1">{po.ship_via ?? '—'}</p>
              </div>
              <div className="px-4 py-2 border-r border-gray-200">
                <p className={label}>F.O.B.</p>
                <p className="text-xs text-gray-800 mt-1">{po.fob ?? '—'}</p>
              </div>
              <div className="px-4 py-2">
                <p className={label}>Freight Forwarder</p>
                <p className="text-xs text-gray-800 mt-1">{po.freight_forwarder ?? '—'}</p>
              </div>
            </div>

            <table className="w-full border-collapse">
              <thead>
                <tr>
                  <th className={`${th} w-12 text-center`}>Item #</th>
                  <th className={`${th} w-28 text-left`}>MFR SKU</th>
                  <th className={`${th} text-left`}>Description</th>
                  <th className={`${th} w-24 text-right`}>Qty</th>
                  <th className={`${th} w-28 text-right`}>Unit Price</th>
                  <th className={`${th} w-28 text-right`}>Total</th>
                </tr>
              </thead>
              <tbody>
                {lines.length === 0 && (
                  <tr><td colSpan={6} className="text-center py-6 text-xs text-gray-400 border border-gray-200">No line items.</td></tr>
                )}
                {lines.map((l, i) => (
                  <tr key={i}>
                    <td className={`${td} text-center text-gray-500`}>{l.line_number ?? i + 1}</td>
                    <td className={`${td} font-mono text-gray-600`}>{l.manufacturer_sku ?? '—'}</td>
                    <td className={td}>{l.description ?? '—'}</td>
                    <td className={`${td} text-right`}>{(l.qty ?? 0).toLocaleString()}</td>
                    <td className={`${td} text-right`}>{fmt(l.unit_price ?? 0)}</td>
                    <td className={`${td} text-right font-medium`}>{fmt((l.qty ?? 0) * (l.unit_price ?? 0))}</td>
                  </tr>
                ))}
              </tbody>
            </table>

            <div className="grid grid-cols-2 border-t border-gray-200">
              <div className="px-6 py-4 border-r border-gray-200">
                <p className={label}>
                  Unit Quantity Total: <span className="text-gray-800 text-xs">{unitTotal.toLocaleString()}</span>
                </p>
                <p className={`${label} mt-3`}>Comments / Special Instructions</p>
                <p className="text-xs text-gray-800 mt-1 whitespace-pre-wrap">{po.comments || '—'}</p>
              </div>
              <div className="px-6 py-4">
                <table className="w-full text-xs">
                  <tbody>
                    {[
                      ['Subtotal', subtotal],
                      ['Tax',      po.tax_amount ?? 0],
                      ['Shipping', po.shipping_amount ?? 0],
                      ['Other',    po.other_amount ?? 0],
                    ].map(([k, v]) => (
                      <tr key={k as string} className="border-b border-gray-100">
                        <td className="py-2 text-gray-500 font-medium uppercase text-[10px] tracking-wide w-24">{k}</td>
                        <td className="py-2 text-right text-gray-800">{fmt(v as number)}</td>
                      </tr>
                    ))}
                    <tr className="border-t-2 border-gray-400">
                      <td className="pt-3 pb-1 font-extrabold text-gray-900 uppercase text-xs tracking-wide">Total</td>
                      <td className="pt-3 pb-1 text-right font-extrabold text-gray-900 text-sm">{fmt(total)}</td>
                    </tr>
                  </tbody>
                </table>
              </div>
            </div>

            <div className="px-6 py-3 bg-gray-50 border-t border-gray-200 flex justify-between text-[10px] text-gray-400">
              <span>Questions? Contact Jackson Trigg at jackson@ironinfidel.com</span>
              <span>Mike Kasdorf at mike@ironinfidel.com</span>
            </div>
          </div>
        </div>
      </main>
    </div>
  )
}
