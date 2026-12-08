import { NextResponse } from "next/server";
export async function GET() {
  try { const r = await fetch(`${process.env.PHP_API_URL || "http://127.0.0.1:8000"}/assignments.php`, { cache: "no-store" }); return NextResponse.json(await r.json(), { status: r.status }); }
  catch { return NextResponse.json({ error: "Không thể kết nối PHP API" }, { status: 502 }); }
}
async function write(request: Request) { try { const r=await fetch(`${process.env.PHP_API_URL||"http://127.0.0.1:8000"}/assignments.php`,{method:request.method,headers:{"Content-Type":"application/json"},body:await request.text()}); return NextResponse.json(await r.json(),{status:r.status}); } catch { return NextResponse.json({error:"Không thể kết nối PHP API"},{status:502}); } }
export const POST=write; export const PUT=write; export const DELETE=write;
