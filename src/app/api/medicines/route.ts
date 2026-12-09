import { NextResponse } from "next/server";
import { supabaseRest } from "@/lib/supabase-rest";
import { requirePermission } from "@/lib/access-control";

const columns = "id,code,name,ingredient,supplier_id,unit_price,expiry_date,clc_group,condition_note,bv_stock_opening,nt_stock_opening,bv_stock_closing,nt_stock_closing,stock_opening_date,stock_closing_date";

function normalize(row: Record<string, unknown>) {
  return {
    ...row,
    price: row.unit_price ?? "",
    expiry: row.expiry_date ?? "",
    group: row.clc_group ?? "",
    condition: row.condition_note ?? "",
    stock: "",
  };
}

export async function GET() {
  const access = await requirePermission("products");
  if (access.response) return access.response;
  try {
    const rows = await supabaseRest<Record<string, unknown>[]>("medicines", {}, `?select=${columns}&order=id.asc`);
    return NextResponse.json(rows.map(normalize));
  } catch (error) {
    return NextResponse.json({ error: error instanceof Error ? error.message : "Không thể kết nối Supabase" }, { status: 502 });
  }
}

async function write(request: Request) {
  const access = await requirePermission("products", true);
  if (access.response) return access.response;
  try {
    const body = await request.json();
    const values = {
      code: body.code ?? "",
      name: body.name ?? "",
      ingredient: body.ingredient ?? null,
      supplier_id: body.supplier_id ?? null,
      unit_price: body.price ?? body.unit_price ?? null,
      expiry_date: body.expiry ?? body.expiry_date ?? null,
      clc_group: body.group ?? body.clc_group ?? null,
      condition_note: body.condition ?? body.condition_note ?? null,
      bv_stock_opening: body.bv_stock_opening ?? 0,
      nt_stock_opening: body.nt_stock_opening ?? 0,
      bv_stock_closing: body.bv_stock_closing ?? 0,
      nt_stock_closing: body.nt_stock_closing ?? 0,
      stock_opening_date: body.stock_opening_date ?? null,
      stock_closing_date: body.stock_closing_date ?? null,
    };
    if (request.method === "POST") {
      const created = await supabaseRest("medicines", { method: "POST", headers: { Prefer: "return=representation" }, body: JSON.stringify(values) });
      return NextResponse.json(created, { status: 201 });
    }
    const id = Number(body.id);
    if (!Number.isInteger(id) || id <= 0) return NextResponse.json({ error: "ID thuốc không hợp lệ" }, { status: 400 });
    const updated = await supabaseRest("medicines", { method: "PATCH", headers: { Prefer: "return=representation" }, body: JSON.stringify(values) }, `?id=eq.${id}`);
    return NextResponse.json(updated);
  } catch (error) {
    return NextResponse.json({ error: error instanceof Error ? error.message : "Không thể lưu thuốc" }, { status: 502 });
  }
}

export const POST = write;
export const PUT = write;

export async function DELETE(request: Request) {
  const access = await requirePermission("products", true);
  if (access.response) return access.response;
  try {
    const body = await request.json();
    const id = Number(body.id);
    if (!Number.isInteger(id) || id <= 0) return NextResponse.json({ error: "ID thuốc không hợp lệ" }, { status: 400 });
    await supabaseRest("medicines", { method: "DELETE" }, `?id=eq.${id}`);
    return NextResponse.json({ ok: true });
  } catch (error) {
    return NextResponse.json({ error: error instanceof Error ? error.message : "Không thể xóa thuốc" }, { status: 502 });
  }
}

