import { NextResponse } from "next/server";
import { supabaseRest } from "@/lib/supabase-rest";
import { requirePermission } from "@/lib/access-control";

const select = "id,username,role,status,permissions";
function normalize(row: Record<string, unknown>) { return { id: row.id, name: row.username, role: row.role, status: row.status, permissions: row.permissions ?? [] }; }
export async function GET() {
  const access = await requirePermission("admin-users");
  if (access.response) return access.response;
  try { const rows=await supabaseRest<Record<string,unknown>[]>("app_users",{},`?select=${select}&order=id.asc`); return NextResponse.json(rows.map(normalize)); }
  catch(error) { return NextResponse.json({error:error instanceof Error?error.message:"Không thể kết nối Supabase"},{status:502}); }
}
async function write(request:Request) {
  const access = await requirePermission("admin-users", true);
  if (access.response) return access.response;
  try {
    const b=await request.json();
    const values={username:b.name??b.username??"",role:b.role??"Member",status:b.status??"Hoạt động",permissions:b.permissions??[]};
    if(request.method==="POST") {
      if(!b.password) return NextResponse.json({error:"Mật khẩu là bắt buộc"},{status:422});
      // Password migration is handled by Supabase Auth; do not write a raw password here.
      return NextResponse.json({error:"Tạo tài khoản cần chuyển qua Supabase Auth ở bước đăng nhập"},{status:501});
    }
    const id=Number(b.id); if(!Number.isInteger(id)||id<=0)return NextResponse.json({error:"ID tài khoản không hợp lệ"},{status:400});
    return NextResponse.json(await supabaseRest("app_users",{method:"PATCH",headers:{Prefer:"return=representation"},body:JSON.stringify(values)},`?id=eq.${id}`));
  } catch(error) { return NextResponse.json({error:error instanceof Error?error.message:"Không thể lưu tài khoản"},{status:502}); }
}
export const POST=write; export const PUT=write;
export async function DELETE(request:Request){const access=await requirePermission("admin-users",true);if(access.response)return access.response;try{const id=Number((await request.json()).id);await supabaseRest("app_users",{method:"DELETE"},`?id=eq.${id}`);return NextResponse.json({ok:true});}catch(error){return NextResponse.json({error:error instanceof Error?error.message:"Không thể xóa tài khoản"},{status:502});}}

