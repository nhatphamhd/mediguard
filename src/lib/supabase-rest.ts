const supabaseUrl = () => process.env.SUPABASE_URL ?? process.env.NEXT_PUBLIC_SUPABASE_URL;
const serviceKey = () => process.env.SUPABASE_SERVICE_ROLE_KEY;

export async function supabaseRest<T = unknown>(
  table: string,
  init: RequestInit = {},
  query = "",
): Promise<T> {
  const url = supabaseUrl();
  const key = serviceKey();
  if (!url || !key) throw new Error("Supabase server environment is not configured");

  const response = await fetch(`${url}/rest/v1/${table}${query}`, {
    ...init,
    headers: {
      apikey: key,
      Authorization: `Bearer ${key}`,
      "Content-Type": "application/json",
      ...(init.headers || {}),
    },
    cache: "no-store",
  });

  const text = await response.text();
  let data: unknown = null;
  try { data = text ? JSON.parse(text) : null; } catch { data = { error: text }; }
  if (!response.ok) {
    const message = typeof data === "object" && data && "message" in data
      ? String((data as { message: unknown }).message)
      : "Supabase request failed";
    throw new Error(message);
  }
  return data as T;
}

