'use server'

import { createClient } from '@/lib/supabase/server'
import { revalidatePath } from 'next/cache'

async function setArchived(id: string, archived: boolean) {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) throw new Error('Not authenticated')

  const now = new Date().toISOString()
  const { error } = await supabase
    .from('products')
    .update({
      is_active:   !archived,
      archived_at: archived ? now : null,
      updated_at:  now,
    })
    .eq('id', id)
  if (error) throw new Error(error.message)

  revalidatePath('/inventory')
  revalidatePath('/skus')
}

export async function archiveProduct(id: string) { return setArchived(id, true) }
export async function restoreProduct(id: string) { return setArchived(id, false) }
