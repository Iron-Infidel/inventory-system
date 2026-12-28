'use server'

import { createClient } from '@/lib/supabase/server'
import { revalidatePath } from 'next/cache'

const STATUSES = ['draft', 'sent', 'confirmed', 'cancelled'] as const
export type POStatus = typeof STATUSES[number]

export async function setPOStatus(id: string, status: POStatus) {
  if (!STATUSES.includes(status)) throw new Error('Invalid status')

  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) throw new Error('Not authenticated')

  const { error } = await supabase
    .from('purchase_orders')
    .update({ status, updated_at: new Date().toISOString() })
    .eq('id', id)
  if (error) throw new Error(error.message)

  revalidatePath('/orders')
  revalidatePath(`/orders/${id}`)
}
