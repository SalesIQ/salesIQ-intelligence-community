import { createServerClient } from '@supabase/ssr'
import { NextResponse } from 'next/server'
import type { NextRequest } from 'next/server'

export async function middleware(request: NextRequest) {
  // Skip if Supabase env vars are missing
  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL
  const supabaseKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY

  if (!supabaseUrl || !supabaseKey) {
    return NextResponse.next()
  }

  try {
    // Forward the pathname to server components (the root layout reads it to
    // decide whether the onboarding gate applies).
    const requestHeaders = new Headers(request.headers)
    requestHeaders.set('x-pathname', request.nextUrl.pathname)
    const response = NextResponse.next({ request: { headers: requestHeaders } })

    const supabase = createServerClient(supabaseUrl, supabaseKey, {
      cookies: {
        get(name) {
          return request.cookies.get(name)?.value
        },
        set(name, value, options) {
          response.cookies.set(name, value, options)
        },
        remove(name, options) {
          response.cookies.set(name, '', options)
        },
      },
    })

    const {
      data: { user },
    } = await supabase.auth.getUser()

    const isAuthPage =
      request.nextUrl.pathname.startsWith('/login') ||
      request.nextUrl.pathname.startsWith('/signup')

    const isPublicPage =
      request.nextUrl.pathname.startsWith('/privacy') ||
      request.nextUrl.pathname.startsWith('/terms') ||
      request.nextUrl.pathname.startsWith('/dpa')

    // Redirect to login if not authenticated
    if (!user && !isAuthPage && !isPublicPage) {
      return NextResponse.redirect(new URL('/login', request.url))
    }

    // Redirect to discovery if already logged in and going to auth pages
    if (user && isAuthPage) {
      return NextResponse.redirect(new URL('/discovery', request.url))
    }

    return response
  } catch {
    // If auth check fails, let the request through to avoid blocking
    return NextResponse.next()
  }
}

export const config = {
  matcher: ['/((?!api|_next/static|_next/image|favicon.ico).*)'],
}
