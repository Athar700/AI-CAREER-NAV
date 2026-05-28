// middleware.ts
//
// PRD §10.1, §10.3, and user-confirmed onboarding redirect rule:
// - Refresh Supabase session on every request
// - Protect /dashboard, /quiz, /profile, /roadmap, /chat, /jobs, /onboarding, /colleges
// - Redirect logged-in users WITHOUT resume to /onboarding when they hit protected routes

import { NextResponse, type NextRequest } from 'next/server';
import { updateSession } from '@/lib/supabase/middleware';

const PROTECTED_ROUTES = [
  '/dashboard',
  '/quiz',
  '/profile',
  '/roadmap',
  '/chat',
  '/jobs',
  '/colleges',
  '/subscription',
];
const ONBOARDING_REQUIRED_ROUTES = ['/dashboard', '/quiz', '/roadmap', '/jobs', '/chat'];
const AUTH_ROUTES = ['/auth/signin', '/auth/signup'];

export async function middleware(request: NextRequest) {
  const { pathname } = request.nextUrl;
  const { response, user } = await updateSession(request);

  const isProtected = PROTECTED_ROUTES.some((r) => pathname.startsWith(r));
  const isAuthRoute = AUTH_ROUTES.some((r) => pathname.startsWith(r));
  const needsOnboarding = ONBOARDING_REQUIRED_ROUTES.some((r) => pathname.startsWith(r));

  // Not logged in + protected route => redirect to signin
  if (!user && isProtected) {
    const url = request.nextUrl.clone();
    url.pathname = '/auth/signin';
    url.searchParams.set('next', pathname);
    return NextResponse.redirect(url);
  }

  // Logged in + on auth page => redirect to dashboard
  if (user && isAuthRoute) {
    return NextResponse.redirect(new URL('/dashboard', request.url));
  }

  // Logged in + on a route that requires onboarding + no resume => force /onboarding
  // We check the resume state via a header set by the server in getUserContext, or
  // via a lightweight cookie flag written at resume confirmation time.
  // For middleware (edge runtime) we use a cookie flag to avoid DB access here.
  if (user && needsOnboarding) {
    const onboardingComplete = request.cookies.get('sensei_onboarding_complete')?.value === '1';
    if (!onboardingComplete && !pathname.startsWith('/onboarding')) {
      return NextResponse.redirect(new URL('/onboarding', request.url));
    }
  }

  return response;
}

export const config = {
  matcher: [
    /*
     * Match all request paths except:
     * - _next/static (static files)
     * - _next/image (image optimization)
     * - favicon.ico
     * - public assets
     * - api routes (they handle their own auth)
     */
    '/((?!_next/static|_next/image|favicon.ico|public|api).*)',
  ],
};
