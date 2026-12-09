import { redirect } from "next/navigation";
import { getCurrentAppUser, hasPageAccess } from "@/lib/access-control";

export default async function AdminAuditLayout({ children }: { children: React.ReactNode }) {
  const user = await getCurrentAppUser();
  if (!user || !hasPageAccess(user, "admin-audit")) redirect("/dashboard");
  return children;
}

