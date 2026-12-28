'use client'

import { useState, useTransition } from 'react'
import { setPOStatus, type POStatus } from './actions'

const NEXT_ACTIONS: Record<POStatus, { label: string; to: POStatus; style: string }[]> = {
  draft: [
    { label: 'Mark as Sent', to: 'sent',      style: 'bg-blue-600 hover:bg-blue-500 text-white' },
    { label: 'Cancel PO',    to: 'cancelled', style: 'bg-gray-800 hover:bg-gray-700 text-red-400' },
  ],
  sent: [
    { label: 'Mark Confirmed', to: 'confirmed', style: 'bg-green-700 hover:bg-green-600 text-white' },
    { label: 'Back to Draft',  to: 'draft',     style: 'bg-gray-800 hover:bg-gray-700 text-gray-300' },
    { label: 'Cancel PO',      to: 'cancelled', style: 'bg-gray-800 hover:bg-gray-700 text-red-400' },
  ],
  confirmed: [
    { label: 'Cancel PO', to: 'cancelled', style: 'bg-gray-800 hover:bg-gray-700 text-red-400' },
  ],
  cancelled: [
    { label: 'Reopen as Draft', to: 'draft', style: 'bg-gray-800 hover:bg-gray-700 text-gray-300' },
  ],
}

export default function POToolbar({
  id, status, mailto,
}: {
  id:     string
  status: POStatus
  mailto: string | null
}) {
  const [pending, startTransition] = useTransition()
  const [error, setError] = useState('')

  const change = (to: POStatus) => {
    if (to === 'cancelled' && !window.confirm('Cancel this purchase order?')) return
    setError('')
    startTransition(async () => {
      try { await setPOStatus(id, to) }
      catch (err) { setError(err instanceof Error ? err.message : String(err)) }
    })
  }

  return (
    <div className="flex flex-col items-end gap-1">
      <div className="flex items-center gap-2 flex-wrap justify-end">
        <button
          onClick={() => window.print()}
          className="px-3 py-1.5 rounded-lg text-sm bg-gray-800 hover:bg-gray-700 text-gray-200 transition-colors"
        >
          Print / Save as PDF
        </button>

        {mailto ? (
          <a
            href={mailto}
            className="px-3 py-1.5 rounded-lg text-sm bg-gray-800 hover:bg-gray-700 text-gray-200 transition-colors"
          >
            Email Vendor
          </a>
        ) : (
          <span
            title="Add a contact email to this vendor to enable this"
            className="px-3 py-1.5 rounded-lg text-sm bg-gray-900 text-gray-600 cursor-not-allowed"
          >
            Email Vendor
          </span>
        )}

        {NEXT_ACTIONS[status].map(a => (
          <button
            key={a.to}
            onClick={() => change(a.to)}
            disabled={pending}
            className={`px-3 py-1.5 rounded-lg text-sm font-medium disabled:opacity-50 transition-colors ${a.style}`}
          >
            {a.label}
          </button>
        ))}
      </div>
      <p className="text-xs text-gray-500">
        To send: Save as PDF, then attach it to the email.
      </p>
      {error && <p className="text-xs text-red-400">{error}</p>}
    </div>
  )
}
