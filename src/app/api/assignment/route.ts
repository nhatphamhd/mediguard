import { NextResponse } from "next/server";
import { supabaseRest } from "@/lib/supabase-rest";
import { requirePermission } from "@/lib/access-control";

const headers = ["Mã thuốc","Tên thuốc","Hoạt chất BHYT / thành phần","Kho BV / NT","Hạn dùng (date) – cận hạn","Còn hạn (ngày)","Mức ưu tiên","Nguyên tắc ưu tiên / hướng xử lý","DS Cung ứng","DS Dược lâm sàng (DLS)","Tổ được phân công (tự động)","Tồn đầu (theo B5)","Tồn mới nhất","SL giảm (+)","Đánh giá hiệu quả","Giá trị giảm dương (VNĐ)","Ngày kiểm tra","NCC (ngắn)","Ngày tồn mới nhất"];
const select = "id,medicine_code,medicine_name,ingredient,warehouse,expiry_date,days_remaining,priority,handling_rule,supplier_name,team_name,payload";
const payloadIndexes = [0,1,2,3,4,5,6,7,8,9,10,14,15,16,17,18,19,20,23];
function output(row: Record<string, unknown>) {
  const payload = Array.isArray(row.payload) ? row.payload : null;
  if (payload && payload.length > Math.max(...payloadIndexes)) return payloadIndexes.map((index) => payload[index] ?? null);
  return [row.medicine_code,row.medicine_name,row.ingredient,row.warehouse,row.expiry_date,row.days_remaining,row.priority,row.handling_rule,null,null,row.team_name,null,null,null,null,null,null,row.supplier_name,null];
}
function values(row: unknown[]) {
  return { medicine_code: row[0] ?? null, medicine_name: row[1] ?? null, ingredient: row[2] ?? null, warehouse: row[3] ?? null, expiry_date: row[4] || null, days_remaining: row[5] == null ? null : Number(row[5]), priority: row[6] ?? null, handling_rule: row[7] ?? null, team_name: row[10] ?? null, supplier_name: row[20] ?? null, payload: row };
}
export async function GET() { const access=await requirePermission("documents"); if(access.response)return access.response; try { const rows=await supabaseRest<Record<string,unknown>[]>("assignments",{},`?select=${select}&order=id.asc`); return NextResponse.json({headers,rows:rows.map(output)}); } catch(error) { return NextResponse.json({error:error instanceof Error?error.message:"Không thể kết nối Supabase"},{status:502}); } }
async function write(request:Request){const access=await requirePermission("documents",true);if(access.response)return access.response;try{const b=await request.json();const row=Array.isArray(b.row)?b.row:b;const data=values(row);if(request.method==="POST")return NextResponse.json(await supabaseRest("assignments",{method:"POST",headers:{Prefer:"return=representation"},body:JSON.stringify(data)}),{status:201});const id=Number(b.id);if(!Number.isInteger(id)||id<=0)return NextResponse.json({error:"ID phân công không hợp lệ"},{status:400});return NextResponse.json(await supabaseRest("assignments",{method:"PATCH",headers:{Prefer:"return=representation"},body:JSON.stringify(data)},`?id=eq.${id}`));}catch(error){return NextResponse.json({error:error instanceof Error?error.message:"Không thể lưu phân công"},{status:502});}}
export const POST=write;export const PUT=write;
export async function DELETE(request:Request){const access=await requirePermission("documents",true);if(access.response)return access.response;try{const b=await request.json();const query=b.id?`?id=eq.${Number(b.id)}`:`?and=(medicine_code.eq.${encodeURIComponent(b.code??"")},warehouse.eq.${encodeURIComponent(b.warehouse??"")})`;await supabaseRest("assignments",{method:"DELETE"},query);return NextResponse.json({ok:true});}catch(error){return NextResponse.json({error:error instanceof Error?error.message:"Không thể xóa phân công"},{status:502});}}

