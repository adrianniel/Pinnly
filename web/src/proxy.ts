import { NextResponse } from "next/server";

/*
 * The admin side's only gate today is in the browser (see components/admin/session.ts),
 * which anyone can get past. So on a deployed site /admin isn't there at all,
 * unless the site opts in to show the design with ADMIN_PREVIEW=on.
 * `next dev` is unchanged. When accounts are real, this checks the admin's
 * session cookie instead.
 */
export function proxy() {
  if (process.env.NODE_ENV !== "production" || process.env.ADMIN_PREVIEW === "on") return NextResponse.next();
  return new NextResponse("Not found", { status: 404, headers: { "content-type": "text/plain; charset=utf-8" } });
}

export const config = {
  matcher: ["/admin", "/admin/:path*"],
};
