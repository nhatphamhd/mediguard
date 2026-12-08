import { NextRequest, NextResponse } from "next/server";
const endpoint = () => `${process.env.PHP_API_URL || "http://127.0.0.1:8000"}/audit.php`;
async function proxy(request: NextRequest) {
  try { const r=await fetch(endpoint(),{method:request.method,headers:{"Content-Type":"application/json"},body:request.method==="GET"?undefined:await request.text(),cache:"no-store"}); return NextResponse.json(await r.json(),{status:r.status}); }
  catch { return NextResponse.json({error:"Không thể kết nối PHP API"},{status:502}); }
}
export const GET=proxy; export const POST=proxy; export const PUT=proxy;
