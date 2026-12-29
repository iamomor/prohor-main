import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";
import { authCookieOptions } from "@/lib/auth/cookies";
import { signedInAppPath, signInPath, workspaceRole } from "@/lib/auth/access";
import { siteOrigin } from "@/lib/auth/validation";
import { publicSupabaseConfig } from "./config";

export async function updateSession(request: NextRequest) {
  let response = NextResponse.next({ request });
  const requiredRole = workspaceRole(request.nextUrl.pathname);
  const accountRoute = request.nextUrl.pathname === "/account" || request.nextUrl.pathname.startsWith("/account/");
  const privateRoute = Boolean(requiredRole || accountRoute);
  const config = publicSupabaseConfig();
  const origin = siteOrigin(process.env.NEXT_PUBLIC_SITE_URL);
  function finish(result: NextResponse) {
    for (const cookie of response.cookies.getAll()) result.cookies.set(cookie);
    // Refresh can set account cookies on public pages too. Keep those responses
    // out of shared caches, including requests made during an Auth/config outage.
    const carriesSession = request.cookies.getAll().some(({ name }) => name.startsWith("sb-")) || response.cookies.getAll().length > 0;
    if (carriesSession || privateRoute || ["/sign-in", "/sign-up", "/forgot-password", "/reset-password"].includes(request.nextUrl.pathname) || request.nextUrl.pathname.startsWith("/auth/") || request.nextUrl.pathname.startsWith("/api/auth/")) {
      result.headers.set("Cache-Control", "private, no-store");
      result.headers.set("Referrer-Policy", "no-referrer");
    }
    return result;
  }
  if (!config || (privateRoute && !origin)) return finish(privateRoute ? NextResponse.json({ code: "auth-unavailable" }, { status: 503 }) : response);
  const { url, key } = config;
  const client = createServerClient(url, key, {
    cookieOptions: authCookieOptions(),
    cookies: {
      getAll: () => request.cookies.getAll(),
      setAll(toSet) {
        toSet.forEach(({ name, value }) => request.cookies.set(name, value));
        const previous = response.cookies.getAll();
        response = NextResponse.next({ request });
        previous.forEach((cookie) => response.cookies.set(cookie));
        toSet.forEach(({ name, value, options }) => response.cookies.set(name, value, options));
      },
    },
  });
  if (privateRoute) {
    // Fast gate only: refresh the session and require a signed-in subject. getClaims verifies the JWT
    // locally (no network) for asymmetric keys. Profile/role checks run once in the layout via requireWorkspace.
    let signedIn = false;
    try { signedIn = Boolean((await client.auth.getClaims()).data?.claims?.sub); } catch { /* treated as signed out */ }
    if (!signedIn) return finish(NextResponse.redirect(new URL(signInPath(request.nextUrl.pathname + request.nextUrl.search), origin!)));
    // Poth belongs to every role, but /app is the mother workspace. Send other
    // signed-in roles to the identical module at /account/poth instead of a
    // mother-only notice, preserving the query (tab/place/filters).
    if (request.nextUrl.pathname === "/app/poth" || request.nextUrl.pathname.startsWith("/app/poth/")) {
      try {
        const { data } = await client.auth.getUser();
        if (data.user) {
          const role = (await client.from("profiles").select("role").eq("user_id", data.user.id).maybeSingle()).data?.role;
          if (role && role !== "mother") {
            const url = request.nextUrl.clone();
            url.pathname = "/account/poth" + request.nextUrl.pathname.slice("/app/poth".length);
            return finish(NextResponse.redirect(url));
          }
        }
      } catch { /* fall through: layout still guards the mother workspace */ }
    }
  } else if (request.cookies.getAll().some(({ name }) => name.startsWith("sb-"))) {
    try {
      const { data } = await client.auth.getUser();
      const pathname = request.nextUrl.pathname;
      // An explicit account-to-plans link should reach the existing public homepage.
      const reviewingPlans = pathname === "/" && request.nextUrl.searchParams.get("view") === "plans";
      const target = !reviewingPlans && data.user?.email_confirmed_at && !data.user.is_anonymous ? signedInAppPath(pathname) : null;
      if (target) {
        const role = (await client.from("profiles").select("role").eq("user_id", data.user!.id).maybeSingle()).data?.role;
        // Warning signs live in every role's shell: mothers keep /app/safety,
        // other signed-in roles land on the same content at /account/safety
        // (calm has an account twin too).
        const safety = pathname === "/safety" || pathname.startsWith("/safety/");
        const destination = role === "mother" ? target
          : safety && role ? ("/account" + pathname)
          : null;
        if (destination) {
          const url = request.nextUrl.clone();
          url.pathname = destination;
          return finish(NextResponse.redirect(url));
        }
      }
    } catch { /* Public pages stay public during Auth outages. */ }
  }
  return finish(response);
}
