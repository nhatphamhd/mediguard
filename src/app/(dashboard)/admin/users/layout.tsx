import { redirect } from "next/navigation";
import { getCurrentAppUser, hasPageAccess } from "@/lib/access-control";

export default async function AdminUsersLayout({ children }: { children: React.ReactNode }) {
  const user = await getCurrentAppUser();
  if (!user || !hasPageAccess(user, "admin-users")) redirect("/dashboard");
  return children;
}

