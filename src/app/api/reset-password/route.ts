import { NextResponse } from "next/server";

const publicKey = () => process.env.SUPABASE_PUBLISHABLE_KEY ?? process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
const supabaseUrl = () => process.env.SUPABASE_URL ?? process.env.NEXT_PUBLIC_SUPABASE_URL;

export async function POST(request: Request) {
  try {
    const payload = await request.json();
    const accessToken = String(payload.accessToken ?? "").trim();
    const password = String(payload.password ?? "");
    if (!accessToken || password.length < 8) {
      return NextResponse.json({ error: "Liên kết không hợp lệ hoặc mật khẩu phải có ít nhất 8 ký tự." }, { status: 422 });
    }

    const url = supabaseUrl();
    const key = publicKey();
    if (!url || !key) throw new Error("Supabase Auth chưa được cấu hình");

    const response = await fetch(`${url}/auth/v1/user`, {
      method: "PUT",
      headers: { apikey: key, Authorization: `Bearer ${accessToken}`, "Content-Type": "application/json" },
      body: JSON.stringify({ password }),
      cache: "no-store",
    });
    if (!response.ok) return NextResponse.json({ error: "Liên kết đã hết hạn hoặc không hợp lệ. Hãy yêu cầu email mới." }, { status: 400 });
    return NextResponse.json({ message: "Đã cập nhật mật khẩu. Bạn có thể đăng nhập bằng mật khẩu mới." });
  } catch (error) {
    return NextResponse.json({ error: error instanceof Error ? error.message : "Không thể cập nhật mật khẩu." }, { status: 502 });
  }
}

