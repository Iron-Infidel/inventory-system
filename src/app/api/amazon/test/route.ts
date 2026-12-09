import { NextResponse } from 'next/server'
import { clearTokenCache } from '@/lib/amazon/spapi'

export async function GET() {
  clearTokenCache()

  const res = await fetch('https://api.amazon.com/auth/o2/token', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      grant_type:    'refresh_token',
      refresh_token: process.env.AMAZON_REFRESH_TOKEN ?? '(not set)',
      client_id:     process.env.AMAZON_CLIENT_ID ?? '(not set)',
      client_secret: process.env.AMAZON_CLIENT_SECRET ?? '(not set)',
    }),
  })

  const body = await res.json()

  return NextResponse.json({
    status:         res.status,
    ok:             res.ok,
    refresh_token_prefix: (process.env.AMAZON_REFRESH_TOKEN ?? '').slice(0, 20) + '...',
    client_id_prefix:     (process.env.AMAZON_CLIENT_ID ?? '').slice(0, 20) + '...',
    response:       body,
  })
}
