import { NextResponse } from 'next/server'
import { clearTokenCache } from '@/lib/amazon/spapi'

export async function GET() {
  clearTokenCache()

  // Step 1: exchange refresh token for access token
  const lwaRes = await fetch('https://api.amazon.com/auth/o2/token', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      grant_type:    'refresh_token',
      refresh_token: process.env.AMAZON_REFRESH_TOKEN ?? '',
      client_id:     process.env.AMAZON_CLIENT_ID ?? '',
      client_secret: process.env.AMAZON_CLIENT_SECRET ?? '',
    }),
  })
  const lwaBody = await lwaRes.json()
  const accessToken = lwaBody.access_token

  // Step 2: test the access token against a simple SP-API endpoint
  let spApiStatus: number | null = null
  let spApiBody: unknown = null
  if (accessToken) {
    const spRes = await fetch(
      'https://sellingpartnerapi-na.amazon.com/sellers/v1/marketplaceParticipations',
      { headers: { 'x-amz-access-token': accessToken } },
    )
    spApiStatus = spRes.status
    spApiBody   = await spRes.json()
  }

  return NextResponse.json({
    refresh_token_prefix: (process.env.AMAZON_REFRESH_TOKEN ?? '').slice(0, 20) + '...',
    lwa_status:    lwaRes.status,
    lwa_ok:        lwaRes.ok,
    access_token_prefix: accessToken ? (accessToken as string).slice(0, 20) + '...' : null,
    spapi_status:  spApiStatus,
    spapi_body:    spApiBody,
  })
}
