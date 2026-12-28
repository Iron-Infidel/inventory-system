'use client'

import { useState, useRef, useCallback } from 'react'
import { updateProduct, updateManufacturerSku, updateManufacturerCost } from './actions'

// ─── Types ────────────────────────────────────────────────────────────────────

type MfrSkuEntry = {
  id: string
  manufacturer_sku: string
  fob_unit_cost: number | null
  manufacturer: {
    id: string
    name: string
    manufacturer_type: string | null
  }
}

export type Product = {
  id: string
  asin: string
  name: string
  product_line: string
  fba_sku: string | null
  g10_sku: string | null
  shopify_sku: string | null
  units_per_carton: number | null
  cbm_per_carton: number | null
  moq: number | null
  low_stock_threshold: number | null
  sales_pct: number | null
  requires_patch: boolean
  is_active: boolean
  manufacturer_sku_map: MfrSkuEntry[]
}

type SortField =
  | 'name' | 'product_line' | 'asin' | 'fba_sku' | 'g10_sku' | 'shopify_sku'
  | 'sales_pct' | 'units_per_carton' | 'cbm_per_carton' | 'moq' | 'low_stock_threshold'
type SortDir = 'asc' | 'desc'

// ─── Column config ────────────────────────────────────────────────────────────

const DEFAULT_COL_WIDTHS: Record<string, number> = {
  name:               200,
  product_line:       170,
  asin:               115,
  fba_sku:             88,
  g10_sku:             88,
  shopify_sku:         88,
  primary_mfr:         95,
  primary_mfr_sku:    148,
  patch_sku:          148,
  primary_cost:        84,
  patch_cost:          84,
  sales_pct:           72,
  units_per_carton:    84,
  cbm_per_carton:      84,
  moq:                 60,
  low_stock_threshold: 84,
  active:              62,
}

// ─── Product name formatter ───────────────────────────────────────────────────
// Turns "128oz Battle Bottle - Betsy" → "128oz Betsy Battle Bottle"

function formatProductName(name: string): string {
  if (!name.includes(' - ')) return name
  const lastDash = name.lastIndexOf(' - ')
  const base    = name.slice(0, lastDash)   // e.g. "128oz Battle Bottle"
  const variant = name.slice(lastDash + 3)  // e.g. "Betsy"

  // If the base starts with a size token like "64oz " or "128oz "
  const sizeMatch = base.match(/^(\d+oz\s)(.+)$/)
  if (sizeMatch) {
    // "128oz " + "Betsy " + "Battle Bottle"
    return `${sizeMatch[1]}${variant} ${sizeMatch[2]}`
  }
  // No leading size token — put variant first
  return `${variant} ${base}`
}

// ─── Editable cell ────────────────────────────────────────────────────────────

function EditableCell({
  value,
  onSave,
  type = 'text',
  placeholder = '—',
  align = 'left',
}: {
  value: string | number | null
  onSave: (value: string) => Promise<void>
  type?: 'text' | 'number'
  placeholder?: string
  align?: 'left' | 'right'
}) {
  const [editing, setEditing] = useState(false)
  const [localValue, setLocalValue] = useState(value != null ? String(value) : '')
  const [saving, setSaving] = useState(false)
  const [saved, setSaved] = useState(false)
  const [error, setError] = useState(false)
  const inputRef = useRef<HTMLInputElement>(null)
  const originalValue = useRef(value != null ? String(value) : '')

  const startEdit = () => {
    setLocalValue(value != null ? String(value) : '')
    originalValue.current = value != null ? String(value) : ''
    setEditing(true)
    setTimeout(() => inputRef.current?.select(), 0)
  }

  const cancel = () => {
    setLocalValue(originalValue.current)
    setEditing(false)
  }

  const save = useCallback(async () => {
    if (localValue === originalValue.current) { setEditing(false); return }
    setSaving(true)
    setEditing(false)
    setError(false)
    try {
      await onSave(localValue)
      originalValue.current = localValue
      setSaved(true)
      setTimeout(() => setSaved(false), 2000)
    } catch {
      setError(true)
      setLocalValue(originalValue.current)
      setTimeout(() => setError(false), 3000)
    } finally {
      setSaving(false)
    }
  }, [localValue, onSave])

  if (editing) {
    return (
      <input
        ref={inputRef}
        type={type}
        value={localValue}
        autoFocus
        onChange={e => setLocalValue(e.target.value)}
        onBlur={save}
        onKeyDown={e => {
          if (e.key === 'Enter') save()
          if (e.key === 'Escape') cancel()
        }}
        className={`
          px-2 py-1 rounded text-sm bg-white border border-blue-400
          outline-none w-full min-w-[40px] text-gray-900
          ${align === 'right' ? 'text-right' : 'text-left'}
        `}
      />
    )
  }

  return (
    <div
      onClick={startEdit}
      className={`
        px-2 py-1 rounded text-sm cursor-text min-w-[40px] select-none transition-colors
        ${align === 'right' ? 'text-right' : 'text-left'}
        ${saving ? 'text-yellow-600' : ''}
        ${saved   ? 'text-green-700 bg-green-50' : ''}
        ${error   ? 'text-red-600 bg-red-50' : ''}
        ${!saving && !saved && !error ? 'hover:bg-blue-50 text-gray-900' : ''}
      `}
    >
      {saving ? <span className="opacity-60">saving…</span>
       : saved  ? <span>✓ {localValue || placeholder}</span>
       : error  ? <span>✗ error</span>
       : <span className={!String(value ?? '').length ? 'text-gray-300' : ''}>
           {value != null ? String(value) : placeholder}
         </span>}
    </div>
  )
}

// ─── Active toggle ────────────────────────────────────────────────────────────

function ActiveToggle({
  productId,
  value,
  onChange,
}: {
  productId: string
  value: boolean
  onChange: (id: string, active: boolean) => void
}) {
  const [saving, setSaving] = useState(false)

  const toggle = async () => {
    setSaving(true)
    try {
      await updateProduct(productId, { is_active: !value })
      onChange(productId, !value)
    } finally {
      setSaving(false)
    }
  }

  return (
    <button
      onClick={toggle}
      disabled={saving}
      className={`
        relative inline-flex w-10 h-6 rounded-full transition-colors duration-200 shrink-0
        ${value ? 'bg-green-500' : 'bg-gray-300'}
        ${saving ? 'opacity-50 cursor-not-allowed' : 'cursor-pointer'}
      `}
    >
      <span className={`
        absolute top-1 w-4 h-4 rounded-full bg-white shadow-sm transition-transform duration-200
        ${value ? 'translate-x-5' : 'translate-x-1'}
      `} />
    </button>
  )
}

// ─── Sort icon ────────────────────────────────────────────────────────────────

function SortIcon({ field, current, dir }: { field: SortField; current: SortField; dir: SortDir }) {
  if (field !== current) return <span className="text-gray-300 ml-1">↕</span>
  return <span className="text-blue-500 ml-1">{dir === 'asc' ? '↑' : '↓'}</span>
}

// ─── Resizable header cells ───────────────────────────────────────────────────

type ResizeHandler = (colKey: string, startX: number, startWidth: number) => void

function ResizeHandle({
  colKey,
  width,
  onResizeStart,
}: {
  colKey: string
  width: number
  onResizeStart: ResizeHandler
}) {
  return (
    <div
      className="absolute right-0 top-0 h-full w-2 cursor-col-resize z-10 hover:bg-blue-400/40 active:bg-blue-500/60 transition-colors"
      onMouseDown={e => {
        e.preventDefault()
        e.stopPropagation()
        onResizeStart(colKey, e.clientX, width)
      }}
      onClick={e => e.stopPropagation()}
    />
  )
}

function SortableTh({
  field, colKey, label, sortField, sortDir, onSort, right, width, onResizeStart,
}: {
  field: SortField
  colKey: string
  label: string
  sortField: SortField
  sortDir: SortDir
  onSort: (f: SortField) => void
  right?: boolean
  width: number
  onResizeStart: ResizeHandler
}) {
  return (
    <th
      onClick={() => onSort(field)}
      style={{ width: width, minWidth: width }}
      className={`
        relative px-3 py-2.5 text-xs font-semibold text-gray-500 uppercase tracking-wide
        whitespace-nowrap cursor-pointer select-none hover:text-gray-800 transition-colors
        ${right ? 'text-right' : 'text-left'}
      `}
    >
      {label}
      <SortIcon field={field} current={sortField} dir={sortDir} />
      <ResizeHandle colKey={colKey} width={width} onResizeStart={onResizeStart} />
    </th>
  )
}

function StaticTh({
  children, right, colKey, width, onResizeStart,
}: {
  children: React.ReactNode
  right?: boolean
  colKey: string
  width: number
  onResizeStart: ResizeHandler
}) {
  return (
    <th
      style={{ width: width, minWidth: width }}
      className={`
        relative px-3 py-2.5 text-xs font-semibold text-gray-500 uppercase tracking-wide
        whitespace-nowrap select-none
        ${right ? 'text-right' : 'text-left'}
      `}
    >
      {children}
      <ResizeHandle colKey={colKey} width={width} onResizeStart={onResizeStart} />
    </th>
  )
}

// ─── Main table ───────────────────────────────────────────────────────────────

export default function SkuTable({ initialProducts }: { initialProducts: Product[] }) {
  const [products, setProducts]     = useState<Product[]>(initialProducts)
  const [search, setSearch]         = useState('')
  const [lineFilter, setLineFilter] = useState('')
  const [mfrFilter, setMfrFilter]   = useState('')
  const [activeFilter, setActiveFilter] = useState<'all' | 'active' | 'inactive'>('active')
  const [hasGapsOnly, setHasGapsOnly]   = useState(false)
  const [sortField, setSortField]   = useState<SortField>('product_line')
  const [sortDir, setSortDir]       = useState<SortDir>('asc')
  const [colWidths, setColWidths]   = useState<Record<string, number>>(DEFAULT_COL_WIDTHS)

  // Column resize drag logic
  const handleResizeStart = useCallback((colKey: string, startX: number, startWidth: number) => {
    const onMouseMove = (e: MouseEvent) => {
      const delta = e.clientX - startX
      setColWidths(prev => ({
        ...prev,
        [colKey]: Math.max(48, startWidth + delta),
      }))
    }
    const onMouseUp = () => {
      document.removeEventListener('mousemove', onMouseMove)
      document.removeEventListener('mouseup', onMouseUp)
    }
    document.addEventListener('mousemove', onMouseMove)
    document.addEventListener('mouseup', onMouseUp)
  }, [])

  // Derived filter options
  const productLines = Array.from(new Set(initialProducts.map(p => p.product_line))).sort()
  const manufacturers = Array.from(new Set(
    initialProducts.flatMap(p =>
      p.manufacturer_sku_map
        .filter(m => m.manufacturer.manufacturer_type !== 'patch')
        .map(m => m.manufacturer.name)
    )
  )).sort()

  // Sort handler
  const handleSort = (field: SortField) => {
    if (field === sortField) setSortDir(d => d === 'asc' ? 'desc' : 'asc')
    else { setSortField(field); setSortDir('asc') }
  }

  // Filter + sort
  const filtered = products
    .filter(p => {
      const q = search.toLowerCase()
      const matchSearch = !q ||
        p.name.toLowerCase().includes(q) ||
        p.asin.toLowerCase().includes(q) ||
        (p.fba_sku ?? '').toLowerCase().includes(q) ||
        (p.g10_sku ?? '').toLowerCase().includes(q) ||
        (p.shopify_sku ?? '').toLowerCase().includes(q) ||
        p.manufacturer_sku_map.some(m => m.manufacturer_sku.toLowerCase().includes(q))

      const matchLine = !lineFilter || p.product_line === lineFilter

      const primaryMfr = p.manufacturer_sku_map.find(
        m => m.manufacturer.manufacturer_type !== 'patch'
      )
      const matchMfr = !mfrFilter || primaryMfr?.manufacturer.name === mfrFilter

      const matchActive =
        activeFilter === 'all'      ? true :
        activeFilter === 'active'   ? p.is_active :
        !p.is_active

      const matchGaps = !hasGapsOnly || (
        p.units_per_carton == null || p.cbm_per_carton == null
      )

      return matchSearch && matchLine && matchMfr && matchActive && matchGaps
    })
    .sort((a, b) => {
      const av = a[sortField] ?? ''
      const bv = b[sortField] ?? ''
      const cmp = av < bv ? -1 : av > bv ? 1 : 0
      return sortDir === 'asc' ? cmp : -cmp
    })

  const handleActiveChange = (id: string, active: boolean) =>
    setProducts(prev => prev.map(p => p.id === id ? { ...p, is_active: active } : p))

  const makeProductUpdater = (id: string, field: keyof Product) =>
    async (val: string) => {
      const parsed = val === '' ? null : (
        ['units_per_carton', 'moq', 'low_stock_threshold'].includes(field as string)
          ? parseInt(val, 10)
          : ['cbm_per_carton', 'sales_pct'].includes(field as string)
          ? parseFloat(val)
          : val
      )
      await updateProduct(id, { [field]: parsed })
      setProducts(prev => prev.map(p => p.id === id ? { ...p, [field]: parsed } : p))
    }

  const makeMfrSkuUpdater = (mapId: string, productId: string) =>
    async (val: string) => {
      await updateManufacturerSku(mapId, val)
      setProducts(prev => prev.map(p => {
        if (p.id !== productId) return p
        return {
          ...p,
          manufacturer_sku_map: p.manufacturer_sku_map.map(m =>
            m.id === mapId ? { ...m, manufacturer_sku: val } : m
          ),
        }
      }))
    }

  const makeMfrCostUpdater = (mapId: string, productId: string) =>
    async (val: string) => {
      const parsed = val.trim() === '' ? null : parseFloat(val)
      if (parsed !== null && (isNaN(parsed) || parsed < 0)) throw new Error('Invalid cost')
      await updateManufacturerCost(mapId, parsed)
      setProducts(prev => prev.map(p => {
        if (p.id !== productId) return p
        return {
          ...p,
          manufacturer_sku_map: p.manufacturer_sku_map.map(m =>
            m.id === mapId ? { ...m, fob_unit_cost: parsed } : m
          ),
        }
      }))
    }

  const clearFilters = () => {
    setSearch('')
    setLineFilter('')
    setMfrFilter('')
    setActiveFilter('active')
    setHasGapsOnly(false)
  }

  const hasActiveFilters = search || lineFilter || mfrFilter ||
    activeFilter !== 'active' || hasGapsOnly

  // Total table width for layout
  const tableWidth = Object.values(colWidths).reduce((a, b) => a + b, 0)

  const thProps = { onResizeStart: handleResizeStart }
  const sortProps = { sortField, sortDir, onSort: handleSort }

  return (
    <div className="flex flex-col flex-1 min-h-0 gap-4">

      {/* ── Filter bar ──────────────────────────────────────────────── */}
      <div className="bg-gray-900 border border-gray-800 rounded-xl p-4 shrink-0">
        <div className="flex flex-wrap gap-3 items-end">

          {/* Search */}
          <div className="flex flex-col gap-1">
            <label className="text-xs text-gray-400 font-medium">Search</label>
            <input
              type="text"
              placeholder="Name, ASIN, any SKU…"
              value={search}
              onChange={e => setSearch(e.target.value)}
              className="bg-gray-800 border border-gray-700 rounded px-3 py-1.5 text-sm text-white placeholder-gray-500 focus:outline-none focus:border-gray-500 w-52"
            />
          </div>

          {/* Product line */}
          <div className="flex flex-col gap-1">
            <label className="text-xs text-gray-400 font-medium">Product Line</label>
            <select
              value={lineFilter}
              onChange={e => setLineFilter(e.target.value)}
              className="bg-gray-800 border border-gray-700 rounded px-3 py-1.5 text-sm text-white focus:outline-none focus:border-gray-500"
            >
              <option value="">All lines</option>
              {productLines.map(l => <option key={l} value={l}>{l}</option>)}
            </select>
          </div>

          {/* Manufacturer */}
          <div className="flex flex-col gap-1">
            <label className="text-xs text-gray-400 font-medium">Manufacturer</label>
            <select
              value={mfrFilter}
              onChange={e => setMfrFilter(e.target.value)}
              className="bg-gray-800 border border-gray-700 rounded px-3 py-1.5 text-sm text-white focus:outline-none focus:border-gray-500"
            >
              <option value="">All manufacturers</option>
              {manufacturers.map(m => <option key={m} value={m}>{m}</option>)}
            </select>
          </div>

          {/* Active status */}
          <div className="flex flex-col gap-1">
            <label className="text-xs text-gray-400 font-medium">Status</label>
            <div className="flex rounded overflow-hidden border border-gray-700 text-sm">
              {(['active', 'all', 'inactive'] as const).map(f => (
                <button
                  key={f}
                  onClick={() => setActiveFilter(f)}
                  className={`px-3 py-1.5 capitalize transition-colors ${
                    activeFilter === f
                      ? 'bg-gray-600 text-white'
                      : 'text-gray-400 hover:bg-gray-700 bg-gray-800'
                  }`}
                >
                  {f}
                </button>
              ))}
            </div>
          </div>

          {/* Has gaps */}
          <div className="flex flex-col gap-1">
            <label className="text-xs text-gray-400 font-medium">Data gaps</label>
            <button
              onClick={() => setHasGapsOnly(v => !v)}
              className={`px-3 py-1.5 rounded border text-sm transition-colors ${
                hasGapsOnly
                  ? 'bg-yellow-500/20 border-yellow-500/50 text-yellow-400'
                  : 'bg-gray-800 border-gray-700 text-gray-400 hover:text-white'
              }`}
            >
              Missing case pack / CBM
            </button>
          </div>

          {/* Result count + clear */}
          <div className="flex items-end gap-3 ml-auto">
            {hasActiveFilters && (
              <button
                onClick={clearFilters}
                className="text-xs text-gray-500 hover:text-white transition-colors py-1.5"
              >
                Clear filters
              </button>
            )}
            <span className="text-gray-400 text-sm pb-1.5">
              {filtered.length} / {products.length} SKUs
            </span>
          </div>
        </div>
      </div>

      {/* ── Table ───────────────────────────────────────────────────── */}
      <div className="flex-1 min-h-0 overflow-x-scroll overflow-y-auto rounded-xl border border-gray-200 bg-white shadow-sm [&::-webkit-scrollbar]:h-2 [&::-webkit-scrollbar]:w-2 [&::-webkit-scrollbar-track]:bg-gray-100 [&::-webkit-scrollbar-thumb]:bg-gray-400 [&::-webkit-scrollbar-thumb]:rounded-full">
        <table
          className="text-sm border-collapse font-mono"
          style={{ width: tableWidth, tableLayout: 'fixed' }}
        >
          <thead>
            <tr className="bg-gray-50 border-b border-gray-200">
              <SortableTh field="name"                colKey="name"                label="Product"      width={colWidths.name}                {...thProps} {...sortProps} />
              <SortableTh field="product_line"        colKey="product_line"        label="Product Line" width={colWidths.product_line}        {...thProps} {...sortProps} />
              <SortableTh field="asin"                colKey="asin"                label="ASIN"         width={colWidths.asin}                {...thProps} {...sortProps} />
              <SortableTh field="fba_sku"             colKey="fba_sku"             label="FBA SKU"      width={colWidths.fba_sku}             {...thProps} {...sortProps} />
              <SortableTh field="g10_sku"             colKey="g10_sku"             label="G10 SKU"      width={colWidths.g10_sku}             {...thProps} {...sortProps} />
              <SortableTh field="shopify_sku"         colKey="shopify_sku"         label="Shopify SKU"  width={colWidths.shopify_sku}         {...thProps} {...sortProps} />
              <StaticTh   colKey="primary_mfr"        width={colWidths.primary_mfr}        {...thProps}>Primary MNFR</StaticTh>
              <StaticTh   colKey="primary_mfr_sku"    width={colWidths.primary_mfr_sku}    {...thProps}>Primary MNFR SKU</StaticTh>
              <StaticTh   colKey="patch_sku"          width={colWidths.patch_sku}          {...thProps}>Patch SKU</StaticTh>
              <StaticTh   colKey="primary_cost"       width={colWidths.primary_cost}       {...thProps} right>FOB $</StaticTh>
              <StaticTh   colKey="patch_cost"         width={colWidths.patch_cost}         {...thProps} right>Patch FOB $</StaticTh>
              <SortableTh field="sales_pct"           colKey="sales_pct"           label="Sales %"      width={colWidths.sales_pct}           {...thProps} {...sortProps} right />
              <SortableTh field="units_per_carton"    colKey="units_per_carton"    label="Units/Ctn"    width={colWidths.units_per_carton}    {...thProps} {...sortProps} right />
              <SortableTh field="cbm_per_carton"      colKey="cbm_per_carton"      label="CBM/Ctn"      width={colWidths.cbm_per_carton}      {...thProps} {...sortProps} right />
              <SortableTh field="moq"                 colKey="moq"                 label="MOQ"          width={colWidths.moq}                 {...thProps} {...sortProps} right />
              <SortableTh field="low_stock_threshold" colKey="low_stock_threshold" label="Low Stock"    width={colWidths.low_stock_threshold} {...thProps} {...sortProps} right />
              <StaticTh   colKey="active"             width={colWidths.active}             {...thProps}>Active</StaticTh>
            </tr>
          </thead>
          <tbody>
            {filtered.length === 0 && (
              <tr>
                <td colSpan={17} className="text-center py-12 text-gray-400">
                  No products match your filters
                </td>
              </tr>
            )}
            {filtered.map((p, i) => {
              const primaryMfr = p.manufacturer_sku_map.find(
                m => m.manufacturer.manufacturer_type !== 'patch'
              )
              const patchMfr = p.manufacturer_sku_map.find(
                m => m.manufacturer.manufacturer_type === 'patch'
              )

              return (
                <tr
                  key={p.id}
                  className={`
                    border-b border-gray-100 transition-colors
                    ${i % 2 === 0 ? 'bg-white' : 'bg-gray-50'}
                    ${!p.is_active ? 'opacity-40' : 'hover:bg-blue-50/30'}
                  `}
                >
                  {/* Product name — reformatted */}
                  <td className="px-3 py-2 text-gray-900 font-medium overflow-hidden">
                    <span
                      className="block truncate"
                      title={`${formatProductName(p.name)} (${p.name})`}
                    >
                      {formatProductName(p.name)}
                    </span>
                  </td>

                  {/* Product line */}
                  <td className="px-3 py-2 text-gray-600 overflow-hidden">
                    <span className="block truncate">{p.product_line}</span>
                  </td>

                  {/* ASIN */}
                  <td className="px-3 py-2 text-gray-500 text-xs overflow-hidden">
                    <span className="block truncate">{p.asin}</span>
                  </td>

                  {/* FBA SKU */}
                  <td className="px-3 py-2 text-gray-500 text-xs overflow-hidden">
                    <span className="block truncate">{p.fba_sku ?? '—'}</span>
                  </td>

                  {/* G10 SKU */}
                  <td className="px-3 py-2 text-gray-500 text-xs overflow-hidden">
                    <span className="block truncate">{p.g10_sku ?? '—'}</span>
                  </td>

                  {/* Shopify SKU */}
                  <td className="px-3 py-2 text-gray-500 text-xs overflow-hidden">
                    <span className="block truncate">{p.shopify_sku ?? '—'}</span>
                  </td>

                  {/* Primary MNFR name */}
                  <td className="px-3 py-2 text-gray-600 text-xs overflow-hidden">
                    <span className="block truncate">{primaryMfr?.manufacturer.name ?? '—'}</span>
                  </td>

                  {/* Primary MNFR SKU — editable */}
                  <td className="px-1 py-1">
                    {primaryMfr
                      ? <EditableCell value={primaryMfr.manufacturer_sku} onSave={makeMfrSkuUpdater(primaryMfr.id, p.id)} />
                      : <span className="px-2 text-gray-300">—</span>}
                  </td>

                  {/* Patch SKU — editable */}
                  <td className="px-1 py-1">
                    {patchMfr
                      ? <EditableCell value={patchMfr.manufacturer_sku} onSave={makeMfrSkuUpdater(patchMfr.id, p.id)} />
                      : <span className="px-2 text-gray-300">—</span>}
                  </td>

                  {/* Primary FOB unit cost — editable */}
                  <td className="px-1 py-1">
                    {primaryMfr
                      ? <EditableCell value={primaryMfr.fob_unit_cost} onSave={makeMfrCostUpdater(primaryMfr.id, p.id)} type="number" placeholder="—" align="right" />
                      : <span className="px-2 text-gray-300">—</span>}
                  </td>

                  {/* Patch FOB unit cost — editable */}
                  <td className="px-1 py-1">
                    {patchMfr
                      ? <EditableCell value={patchMfr.fob_unit_cost} onSave={makeMfrCostUpdater(patchMfr.id, p.id)} type="number" placeholder="—" align="right" />
                      : <span className="px-2 text-gray-300">—</span>}
                  </td>

                  {/* Sales % */}
                  <td className="px-1 py-1">
                    <EditableCell value={p.sales_pct} onSave={makeProductUpdater(p.id, 'sales_pct')} type="number" placeholder="—" align="right" />
                  </td>

                  {/* Units/carton */}
                  <td className="px-1 py-1">
                    <EditableCell value={p.units_per_carton} onSave={makeProductUpdater(p.id, 'units_per_carton')} type="number" placeholder="—" align="right" />
                  </td>

                  {/* CBM/carton */}
                  <td className="px-1 py-1">
                    <EditableCell value={p.cbm_per_carton} onSave={makeProductUpdater(p.id, 'cbm_per_carton')} type="number" placeholder="—" align="right" />
                  </td>

                  {/* MOQ */}
                  <td className="px-1 py-1">
                    <EditableCell value={p.moq} onSave={makeProductUpdater(p.id, 'moq')} type="number" placeholder="—" align="right" />
                  </td>

                  {/* Low stock */}
                  <td className="px-1 py-1">
                    <EditableCell value={p.low_stock_threshold} onSave={makeProductUpdater(p.id, 'low_stock_threshold')} type="number" placeholder="—" align="right" />
                  </td>

                  {/* Active toggle */}
                  <td className="px-3 py-2">
                    <ActiveToggle productId={p.id} value={p.is_active} onChange={handleActiveChange} />
                  </td>
                </tr>
              )
            })}
          </tbody>
        </table>
      </div>

      <p className="text-gray-500 text-xs shrink-0">
        Click any MNFR SKU, FOB $, or the last 5 columns to edit inline. Press Enter or click away to save. Drag column borders to resize.
      </p>
    </div>
  )
}
