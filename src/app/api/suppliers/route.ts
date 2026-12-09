import { NextResponse } from "next/server";
import { supabaseRest } from "@/lib/supabase-rest";
import { requirePermission } from "@/lib/access-control";

const select = "id,code,name,added_date,active";
export async function GET() {
  const access = await requirePermission("suppliers");
  if (access.response) return access.response;
  try { return NextResponse.json({ suppliers: await supabaseRest("suppliers", {}, `?select=${select}&order=id.asc`) }); }
  catch (error) { return NextResponse.json({ error: error instanceof Error ? error.message : "Không thể kết nối Supabase" }, { status: 502 }); }
}
async function write(request: Request) {
  const access = await requirePermission("suppliers", true);
  if (access.response) return access.response;
  try {
    const body = await request.json();
    const values = { code: body.code ?? "", name: body.name ?? "", added_date: body.added_date ?? null, active: body.active !== false };
    if (request.method === "POST") return NextResponse.json(await supabaseRest("suppliers", { method: "POST", headers: { Prefer: "return=representation" }, body: JSON.stringify(values) }), { status: 201 });
    const id = Number(body.id);
    if (!Number.isInteger(id) || id <= 0) return NextResponse.json({ error: "ID nhà cung cấp không hợp lệ" }, { status: 400 });
    return NextResponse.json(await supabaseRest("suppliers", { method: "PATCH", headers: { Prefer: "return=representation" }, body: JSON.stringify(values) }, `?id=eq.${id}`));
  } catch (error) { return NextResponse.json({ error: error instanceof Error ? error.message : "Không thể lưu nhà cung cấp" }, { status: 502 }); }
}
export const POST = write;
export const PUT = write;
export async function DELETE(request: Request) {
  const access = await requirePermission("suppliers", true);
  if (access.response) return access.response;
  try { const id = Number((await request.json()).id); await supabaseRest("suppliers", { method: "DELETE" }, `?id=eq.${id}`); return NextResponse.json({ ok: true }); }
  catch (error) { return NextResponse.json({ error: error instanceof Error ? error.message : "Không thể xóa nhà cung cấp" }, { status: 502 }); }
}

