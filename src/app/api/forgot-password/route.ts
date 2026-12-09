import { NextResponse } from "next/server";
import { supabaseRest } from "@/lib/supabase-rest";

const publicKey = () => process.env.SUPABASE_PUBLISHABLE_KEY ?? process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
const supabaseUrl = () => process.env.SUPABASE_URL ?? process.env.NEXT_PUBLIC_SUPABASE_URL;

export async function POST(request: Request) {
  try {
    const payload = await request.json();
    const username = String(payload.username ?? "").trim().toLowerCase();
    if (!username) return NextResponse.json({ error: "Vui lòng nhập tên đăng nhập." }, { status: 422 });

    const rows = await supabaseRest<Record<string, unknown>[]>("app_users", {}, `?select=auth_email&username=eq.${encodeURIComponent(username)}&limit=1`);
    const email = String(rows[0]?.auth_email ?? "").trim();
    const url = supabaseUrl();
    const key = publicKey();

    // Always return the same message so the endpoint does not reveal whether
    // a username exists. No email is sent when the account has no auth_email.
    if (email && url && key) {
      const response = await fetch(`${url}/auth/v1/recover`, {
        method: "POST",
        headers: { apikey: key, "Content-Type": "application/json" },
        body: JSON.stringify({ email, redirect_to: `${(process.env.APP_URL ?? process.env.NEXT_PUBLIC_APP_URL ?? "https://mediguard-seven.vercel.app").replace(/\/$/, "")}/login` }),
        cache: "no-store",
      });
      if (!response.ok) {
        const detail = await response.text();
        console.error("Supabase recovery request failed", response.status, detail);
      }
    }

    return NextResponse.json({ message: "Nếu tài khoản tồn tại, hướng dẫn khôi phục đã được gửi đến email liên kết." });
  } catch (error) {
    return NextResponse.json({ error: error instanceof Error ? error.message : "Không thể gửi email khôi phục." }, { status: 502 });
  }
}

