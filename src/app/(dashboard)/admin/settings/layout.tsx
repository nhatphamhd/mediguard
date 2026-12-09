import { redirect } from "next/navigation";
import { getCurrentAppUser, hasPageAccess } from "@/lib/access-control";

export default async function AdminSettingsLayout({ children }: { children: React.ReactNode }) {
  const user = await getCurrentAppUser();
  if (!user || !hasPageAccess(user, "admin-settings")) redirect("/dashboard");
  return children;
}

