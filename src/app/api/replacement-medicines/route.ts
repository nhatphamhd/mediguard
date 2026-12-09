import { NextResponse } from "next/server";
import { supabaseRest } from "@/lib/supabase-rest";
import { requirePermission } from "@/lib/access-control";

const select = "id,medicine_code,atc_code,route_code,active_ingredient,administration_route";
function normalize(row: Record<string, unknown>) { return { id: row.id, code: row.medicine_code, atc: row.atc_code, routeCode: row.route_code, name: row.active_ingredient, routeName: row.administration_route }; }
export async function GET() {
  const access = await requirePermission("products");
  if (access.response) return access.response;
  try { const rows = await supabaseRest<Record<string, unknown>[]>("replacement_medicines", {}, `?select=${select}&order=id.asc`); return NextResponse.json(rows.map(normalize)); }
  catch (error) { return NextResponse.json({ error: error instanceof Error ? error.message : "Không thể kết nối Supabase" }, { status: 502 }); }
}
async function write(request: Request) {
  const access = await requirePermission("products", true);
  if (access.response) return access.response;
  try {
    const body = await request.json();
    const values = { medicine_code: body.code ?? body.medicine_code ?? "", atc_code: body.atc ?? body.atc_code ?? null, route_code: body.routeCode ?? body.route_code ?? null, active_ingredient: body.name ?? body.active_ingredient ?? "", administration_route: body.routeName ?? body.route_name ?? null };
    if (request.method === "POST") return NextResponse.json(await supabaseRest("replacement_medicines", { method: "POST", headers: { Prefer: "return=representation" }, body: JSON.stringify(values) }), { status: 201 });
    const id = Number(body.id);
    return NextResponse.json(await supabaseRest("replacement_medicines", { method: "PATCH", headers: { Prefer: "return=representation" }, body: JSON.stringify(values) }, `?id=eq.${id}`));
  } catch (error) { return NextResponse.json({ error: error instanceof Error ? error.message : "Không thể lưu thuốc thay thế" }, { status: 502 }); }
}
export const POST = write;
export const PUT = write;
export async function DELETE(request: Request) {
  const access = await requirePermission("products", true);
  if (access.response) return access.response;
  try { const id = Number((await request.json()).id); await supabaseRest("replacement_medicines", { method: "DELETE" }, `?id=eq.${id}`); return NextResponse.json({ ok: true }); }
  catch (error) { return NextResponse.json({ error: error instanceof Error ? error.message : "Không thể xóa thuốc thay thế" }, { status: 502 }); }
}

