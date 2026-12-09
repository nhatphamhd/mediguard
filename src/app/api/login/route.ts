import { NextResponse } from "next/server";
import { supabaseRest } from "@/lib/supabase-rest";

export async function POST(request: Request) {
  try {
    const payload = await request.json();
    const username = String(payload.username ?? "").trim();
    const password = String(payload.password ?? "");
    if (!username || !password) return NextResponse.json({ error: "Vui lòng nhập tên đăng nhập và mật khẩu" }, { status: 422 });

    const rows = await supabaseRest<Record<string, unknown>[]>("app_users", {}, `?select=id,username,role,status,permissions,auth_email&username=eq.${encodeURIComponent(username)}&limit=1`);
    const account = rows[0];
    if (!account || account.status === "Tạm khóa") return NextResponse.json({ error: "Tên đăng nhập hoặc mật khẩu không chính xác" }, { status: 401 });

    const email = String(account.auth_email || `${username}@mediguard.local`);
    // Prefer server-only names. Keep the NEXT_PUBLIC fallbacks so existing
    // deployments continue to work while the variables are migrated.
    const url = process.env.SUPABASE_URL ?? process.env.NEXT_PUBLIC_SUPABASE_URL;
    const key = process.env.SUPABASE_PUBLISHABLE_KEY ?? process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
    if (!url || !key) throw new Error("Supabase Auth chưa được cấu hình");
    const auth = await fetch(`${url}/auth/v1/token?grant_type=password`, { method: "POST", headers: { apikey: key, "Content-Type": "application/json" }, body: JSON.stringify({ email, password }), cache: "no-store" });
    const data = await auth.json();
    if (!auth.ok) return NextResponse.json({ error: "Tên đăng nhập hoặc mật khẩu không chính xác" }, { status: 401 });
    const result = NextResponse.json({ id: account.id, name: account.username, role: account.role, status: account.status, permissions: account.permissions ?? [] });
    result.cookies.set("mediguard_access_token", data.access_token, { httpOnly: true, sameSite: "lax", secure: process.env.NODE_ENV === "production", maxAge: data.expires_in ?? 3600, path: "/" });
    if (data.refresh_token) result.cookies.set("mediguard_refresh_token", data.refresh_token, { httpOnly: true, sameSite: "lax", secure: process.env.NODE_ENV === "production", maxAge: 60 * 60 * 24 * 30, path: "/" });
    result.cookies.set("mediguard_session", "authenticated", { httpOnly: true, sameSite: "lax", secure: process.env.NODE_ENV === "production", maxAge: 60 * 60 * 8, path: "/" });
    return result;
  } catch (error) { return NextResponse.json({ error: error instanceof Error ? error.message : "Không thể kết nối máy chủ" }, { status: 502 }); }
}

