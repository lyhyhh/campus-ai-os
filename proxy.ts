import { NextResponse, type NextRequest } from "next/server"
import { readSessionUserId } from "@/lib/auth/token"

export function proxy(request: NextRequest) {
  const { pathname } = request.nextUrl
  const loggedIn = Boolean(readSessionUserId(request.cookies.get("campus_session")?.value))
  if (pathname === "/login" || pathname === "/forgot") {
    if (pathname === "/login" && loggedIn) return NextResponse.redirect(new URL("/", request.url))
    return NextResponse.next()
  }
  if (pathname === "/api/session/cas") return NextResponse.next()
  if (pathname === "/api/federation/query") return NextResponse.next()
  if (pathname === "/api/session" && (request.method === "POST" || request.method === "DELETE")) {
    return NextResponse.next()
  }
  if (!loggedIn && pathname.startsWith("/api/")) {
    return NextResponse.json({ error: "请先登录。" }, { status: 401 })
  }
  if (!loggedIn) return NextResponse.redirect(new URL("/login", request.url))
  return NextResponse.next()
}

export const config = {
  matcher: ["/((?!_next/static|_next/image|favicon.ico|.*\\.(?:svg|png|jpg|jpeg|gif|webp|ico)$).*)"],
}
