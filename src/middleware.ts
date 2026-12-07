import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";
import { getToken } from "next-auth/jwt";
import { isAdminRole } from "./lib/roles";

// Must match SESSION_COOKIE_NAME in src/lib/auth.ts (not imported: middleware runs on the edge)
const COOKIE_NAME = "next-auth.session-token-delivaryboy";

export async function middleware(request: NextRequest) {
  const token = await getToken({
    req: request,
    secret: process.env.NEXTAUTH_SECRET,
    cookieName: COOKIE_NAME,
  });

  const { pathname } = request.nextUrl;
  const isSigninPage = pathname === "/signin";

  // A session counts only if it belongs to an admin and its backend token is still valid.
  const hasValidSession = !!token && isAdminRole(token.role) && !token.error;

  if (!hasValidSession && !isSigninPage) {
    const response = NextResponse.redirect(new URL("/signin", request.url));
    // Drop a stale or non-admin session cookie so the sign-in page is shown.
    if (token) response.cookies.delete(COOKIE_NAME);
    return response;
  }

  if (hasValidSession && isSigninPage) {
    return NextResponse.redirect(new URL("/", request.url));
  }

  return NextResponse.next();
}

export const config = {
  matcher: ["/((?!api|_next/static|_next/image|favicon.ico).*)"],
};
