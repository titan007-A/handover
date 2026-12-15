import { requireAdmin } from "@/lib/auth/session";
import { Tabs } from "./Tabs";

export const metadata = { robots: { index: false } };

export default async function AdminLayout({ children }: { children: React.ReactNode }) {
  await requireAdmin();
  return (
    <>
      <Tabs />
      {children}
    </>
  );
}
