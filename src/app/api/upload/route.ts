import { NextRequest, NextResponse } from 'next/server'
import { createClient } from '@supabase/supabase-js'
import { requireWorkspaceId } from '@/lib/auth'
import { logError } from '@/lib/logger'

const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL || ''
const supabaseServiceKey = process.env.SUPABASE_SERVICE_ROLE_KEY || ''

/**
 * POST — Upload a base64 image to Supabase Storage.
 * Body: { base64, contentType, filename? }
 * Returns: { url } — public URL of the uploaded image.
 */
export async function POST(req: NextRequest) {
  try {
    const { base64, contentType, filename } = await req.json()

    if (!base64 || !contentType) {
      return NextResponse.json(
        { success: false, error: 'base64 et contentType requis' },
        { status: 400 },
      )
    }

    if (!supabaseUrl || !supabaseServiceKey) {
      return NextResponse.json({ success: false, error: 'Supabase non configuré' }, { status: 500 })
    }

    const supabase = createClient(supabaseUrl, supabaseServiceKey)
    const workspaceId = await requireWorkspaceId()

    // Convert base64 to buffer
    const buffer = Buffer.from(base64, 'base64')

    // Generate unique filename
    const ext = contentType.split('/')[1] || 'png'
    const name = filename || `${Date.now()}-${Math.random().toString(36).slice(2, 8)}.${ext}`
    const path = `signatures/${workspaceId}/${name}`

    // Upload to Supabase Storage
    const { error: uploadError } = await supabase.storage.from('uploads').upload(path, buffer, {
      contentType,
      upsert: true,
    })

    if (uploadError) {
      // If bucket doesn't exist, create it
      if (uploadError.message?.includes('not found') || uploadError.message?.includes('Bucket')) {
        await supabase.storage.createBucket('uploads', { public: true })
        const { error: retryError } = await supabase.storage
          .from('uploads')
          .upload(path, buffer, { contentType, upsert: true })
        if (retryError) {
          console.error('[upload] Retry failed:', retryError)
          return NextResponse.json({ success: false, error: retryError.message }, { status: 500 })
        }
      } else {
        console.error('[upload] Upload failed:', uploadError)
        return NextResponse.json({ success: false, error: uploadError.message }, { status: 500 })
      }
    }

    // Get public URL
    const { data: urlData } = supabase.storage.from('uploads').getPublicUrl(path)

    return NextResponse.json({ success: true, url: urlData.publicUrl })
  } catch (error) {
    logError('upload', error)
    return NextResponse.json({ success: false, error: 'Erreur serveur' }, { status: 500 })
  }
}
