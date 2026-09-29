import type { ReactNode } from "react";
import { notFound } from "next/navigation";
import { getSuperadmin } from "@/lib/admin-access";
import "../dashboard/dashboard.css";

/**
 * Vahti AI:n ylläpitonäkymät (/[locale]/admin/...). Vain superadmin-roolille;
 * muille 404, jottei ylläpito-osion olemassaoloa paljasteta.
 */
export default async function AdminLayout({ children }: { children: ReactNode }) {
  if (!(await getSuperadmin())) notFound();
  return (
    <div style={{ minHeight: "100vh", background: "var(--bg)" }}>
      <main className="dash-content" style={{ maxWidth: 1180, margin: "0 auto" }}>
        {children}
      </main>
    </div>
  );
}
