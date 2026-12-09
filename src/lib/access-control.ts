import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import { supabaseRest } from "@/lib/supabase-rest";

export type AccessPage =
  | "dashboard"
  | "products"
  | "documents"
  | "suppliers"
  | "alerts"
  | "admin-users"
  | "admin-audit"
  | "admin-settings";

export type AppUser = {
  id: number;
  username: string;
  role: string;
  status: string;
  permissions: string[];
  authEmail?: string;
};

const pageLabels: Record<AccessPage, string[]> = {
  dashboard: ["Tổng quan", "dashboard"],
  products: ["Quản lý thuốc cận hạn", "Tra cứu thuốc / tồn kho", "products"],
  documents: ["Phân công tổ", "documents"],
  suppliers: ["Nhà cung cấp", "suppliers"],
  alerts: ["Hiệu quả nhân viên", "alerts"],
  "admin-users": ["Quản trị viên / Phân quyền", "Người dùng", "admin-users"],
  "admin-audit": ["Nhật ký hoạt động", "admin-audit"],
  "admin-settings": ["Cài đặt hệ thống", "admin-settings"],
};

const roleDefaults: Record<string, AccessPage[]> = {
  Member: ["dashboard", "products", "documents", "alerts"],
  "View-only": ["dashboard", "products", "documents", "alerts", "suppliers"],
  "Report Admin": ["dashboard", "products", "documents", "alerts"],
  Manager: ["dashboard", "products", "documents", "suppliers", "alerts"],
  Supply: ["dashboard", "products", "documents", "suppliers"],
  "Cung ứng": ["dashboard", "products", "documents", "suppliers"],
  "Clinical Pharmacy": ["dashboard", "products", "documents"],
  "Dược lâm sàng": ["dashboard", "products", "documents"],
  Employee: ["dashboard", "products", "documents"],
  "Nhân viên": ["dashboard", "products", "documents"],
};

const readOnlyRoles = new Set(["View-only", "Report Admin", "Viewer", "Người xem"]);

function isAdmin(user: AppUser) {
  return user.role === "Admin" || user.role === "Super Admin";
}

function normalizePermissions(user: AppUser): AccessPage[] {
  if (isAdmin(user)) return Object.keys(pageLabels) as AccessPage[];
  const values = user.permissions.map((permission) => permission.trim().toLowerCase());
  const explicit = (Object.keys(pageLabels) as AccessPage[]).filter((page) =>
    pageLabels[page].some((label) => values.includes(label.toLowerCase())),
  );
  if (explicit.length) return explicit;
  return roleDefaults[user.role] ?? ["dashboard"];
}

function canAccess(user: AppUser, page: AccessPage) {
  return normalizePermissions(user).includes(page);
}

export function hasPageAccess(user: AppUser, page: AccessPage) {
  return canAccess(user, page);
}

function canWrite(user: AppUser) {
  return isAdmin(user) || !readOnlyRoles.has(user.role);
}

async function findAccountByEmail(email: string) {
  const select = "id,username,role,status,permissions,auth_email";
  const rows = await supabaseRest<Record<string, unknown>[]>(
    "app_users",
    {},
    `?select=${select}&auth_email=eq.${encodeURIComponent(email)}&limit=1`,
  );
  if (rows[0]) return rows[0];

  // Legacy accounts may use username@mediguard.local without storing auth_email.
  const legacyUsername = email.endsWith("@mediguard.local") ? email.split("@")[0] : "";
  if (!legacyUsername) return null;
  const legacyRows = await supabaseRest<Record<string, unknown>[]>(
    "app_users",
    {},
    `?select=${select}&username=eq.${encodeURIComponent(legacyUsername)}&limit=1`,
  );
  return legacyRows[0] ?? null;
}

export async function getCurrentAppUser(): Promise<AppUser | null> {
  try {
    const cookieStore = await cookies();
    if (cookieStore.get("mediguard_session")?.value !== "authenticated") return null;
    let accessToken = cookieStore.get("mediguard_access_token")?.value;
    if (!accessToken) return null;

    const url = process.env.SUPABASE_URL ?? process.env.NEXT_PUBLIC_SUPABASE_URL;
    const key = process.env.SUPABASE_PUBLISHABLE_KEY ?? process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
    if (!url || !key) return null;

    let response = await fetch(`${url}/auth/v1/user`, {
      headers: { apikey: key, Authorization: `Bearer ${accessToken}` },
      cache: "no-store",
    });
    if (!response.ok) {
      const refreshToken = cookieStore.get("mediguard_refresh_token")?.value;
      if (refreshToken) {
        const refreshed = await fetch(`${url}/auth/v1/token?grant_type=refresh_token`, {
          method: "POST",
          headers: { apikey: key, "Content-Type": "application/json" },
          body: JSON.stringify({ refresh_token: refreshToken }),
          cache: "no-store",
        });
        if (refreshed.ok) {
          const refreshedData = (await refreshed.json()) as { access_token?: string; refresh_token?: string; expires_in?: number };
          if (refreshedData.access_token) {
            accessToken = refreshedData.access_token;
            cookieStore.set("mediguard_access_token", accessToken, { httpOnly: true, sameSite: "lax", secure: process.env.NODE_ENV === "production", maxAge: refreshedData.expires_in ?? 3600, path: "/" });
            if (refreshedData.refresh_token) cookieStore.set("mediguard_refresh_token", refreshedData.refresh_token, { httpOnly: true, sameSite: "lax", secure: process.env.NODE_ENV === "production", maxAge: 60 * 60 * 24 * 30, path: "/" });
            response = await fetch(`${url}/auth/v1/user`, {
              headers: { apikey: key, Authorization: `Bearer ${accessToken}` },
              cache: "no-store",
            });
          }
        }
      }
    }
    if (!response.ok) return null;
    const authUser = (await response.json()) as { email?: string };
    if (!authUser.email) return null;

    const account = await findAccountByEmail(authUser.email);
    if (!account || String(account.status ?? "") === "Tạm khóa") return null;
    const permissions = Array.isArray(account.permissions)
      ? account.permissions.map(String)
      : typeof account.permissions === "string"
        ? (() => { try { const parsed = JSON.parse(account.permissions as string); return Array.isArray(parsed) ? parsed.map(String) : []; } catch { return []; } })()
        : [];
    return {
      id: Number(account.id),
      username: String(account.username ?? ""),
      role: String(account.role ?? "Member"),
      status: String(account.status ?? "Hoạt động"),
      permissions,
      authEmail: authUser.email,
    };
  } catch {
    return null;
  }
}

export async function requirePermission(page: AccessPage, write = false) {
  const user = await getCurrentAppUser();
  if (!user) return { user: null, response: NextResponse.json({ error: "Unauthorized" }, { status: 401 }) };
  if (!canAccess(user, page)) return { user: null, response: NextResponse.json({ error: "Forbidden" }, { status: 403 }) };
  if (write && !canWrite(user)) return { user: null, response: NextResponse.json({ error: "Chỉ có quyền xem dữ liệu" }, { status: 403 }) };
  return { user, response: null };
}

export async function requireAuthenticated() {
  const user = await getCurrentAppUser();
  if (!user) return { user: null, response: NextResponse.json({ error: "Unauthorized" }, { status: 401 }) };
  return { user, response: null };
}

export function isAdminUser(user: AppUser) {
  return isAdmin(user);
}

