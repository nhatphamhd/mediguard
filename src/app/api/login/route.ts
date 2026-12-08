import { NextResponse } from "next/server";

export async function POST(request: Request) {
  try {
    const payload = await request.json();
    const endpoint = `${process.env.PHP_API_URL || "http://127.0.0.1:8000"}/users.php`;
    const response = await fetch(endpoint, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "login", username: payload.username, password: payload.password }),
      cache: "no-store",
    });
    const data = await response.json();
    if (!response.ok) return NextResponse.json({ error: data?.error || "Đăng nhập thất bại" }, { status: response.status });
    const result = NextResponse.json(data);
    result.cookies.set("mediguard_session", "authenticated", {
      httpOnly: true,
      sameSite: "lax",
      secure: process.env.NODE_ENV === "production",
      maxAge: 60 * 60 * 8,
      path: "/",
    });
    return result;
  } catch {
    return NextResponse.json({ error: "Không thể kết nối máy chủ" }, { status: 502 });
  }
}
