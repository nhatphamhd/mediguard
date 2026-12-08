import Sidebar from "@/components/layout/sidebar";

export default function DashboardLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="app-layout">
      <Sidebar />
      <main className="main-content">
        <style>{`
          .page-heading { margin-bottom: 12px; }
          .page-heading .eyebrow,
          .page-heading > div:first-child > p,
          .page-heading .profile { display: none; }
          .page-heading h1 { margin: 0; font-size: 24px; }
          .heading-actions { gap: 0; }
          .products-table-scroll { scrollbar-width: none; }
          .products-table-scroll::-webkit-scrollbar { display: none; }
          body:has(.products-page-root) { overflow: hidden; }
          body:has(.products-page-root) .main-content { height: 100vh; overflow: hidden; }
          .products-page-root > .relative { min-height: 0; }
          .app-layout > .sidebar .brand-mark-image { background: transparent !important; border: 0 !important; padding: 0 !important; overflow: hidden; }
          .app-layout > .sidebar .brand-mark-image img { width: 100%; max-width: none; height: 100%; transform: none; object-fit: cover; }
          body:has(.replacement-lookup-page) { overflow: hidden; }
          body:has(.replacement-lookup-page) .main-content { height: 100vh; overflow: hidden; }
          body:has(.replacement-lookup-page) .main-content { padding-bottom: 0; }
          table tbody tr.selected td,
          table tbody tr.assignment-selected-row td,
          table tbody tr.product-selected-row td {
            background: #eaf6fb !important;
            box-shadow: inset 0 1px 0 #8fd0dc, inset 0 -1px 0 #8fd0dc;
          }
        `}</style>
        {children}
      </main>
    </div>
  );
}
