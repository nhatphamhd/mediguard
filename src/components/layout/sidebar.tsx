"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { ChevronLeft, ChevronRight, ClipboardList, Database, FileText, LayoutDashboard, LogOut, Package, Settings, Users } from "lucide-react";

const links = [
  ["/dashboard", "Tổng quan", LayoutDashboard],
  ["/products", "Quản lý thuốc cận hạn", Package],
  ["/suppliers", "Nhà cung cấp", Database],
  ["/documents", "Phân Công Tổ", FileText],
  ["/alerts", "Hiệu quả nhân viên", Database],
  ["/admin/users", "Quản trị viên / Phân quyền", Users],
  ["/admin/audit", "Nhật ký hoạt động", ClipboardList],
  ["/admin/settings", "Cài đặt hệ thống", Settings],
] as const;

const productChildren = [
  ["/products?tab=lookup", "D/s thuốc thay thế"],
] as const;

export default function Sidebar() {
  const path = usePathname();
  const [selectedProductTab, setSelectedProductTab] = useState("expiry");
  const [collapsed, setCollapsed] = useState(false);
  const [hovered, setHovered] = useState(false);
  const router = useRouter();
  const [user, setUser] = useState({ name: "administrator", role: "Admin" });
  useEffect(() => {
    (async () => {
      try {
        const saved = JSON.parse(localStorage.getItem("mediguard_user") || "null");
        const response = await fetch("/api/admin-users", { cache: "no-store" });
        const accounts = await response.json();
        const list = Array.isArray(accounts) ? accounts : [];
        const current = saved?.name ? list.find((x: { name?: string }) => x.name === saved.name) : null;
        const account = current || list.find((x: { role?: string; status?: string }) => x.role === "Admin" && x.status !== "Tạm khóa");
        if (account?.name) {
          const profile = { name: account.name, role: account.role || "Admin" };
          setUser(profile);
          localStorage.setItem("mediguard_user", JSON.stringify(profile));
        }
      } catch { /* Keep the fallback profile when the server is unavailable. */ }
    })();
  }, []);
  useEffect(() => {
    const syncTab = () => setSelectedProductTab(new URLSearchParams(window.location.search).get("tab") || "expiry");
    syncTab();
    const current = JSON.parse(localStorage.getItem("mediguard_user") || "null");
    const pageNames:Record<string,string>={"/dashboard":"Tổng quan","/products":"Quản lý thuốc cận hạn","/products?tab=lookup":"D/s thuốc thay thế","/suppliers":"Nhà cung cấp","/documents":"Phân công tổ","/alerts":"Hiệu quả nhân viên","/admin/users":"Quản trị viên / Phân quyền","/admin/audit":"Nhật ký hoạt động","/admin/settings":"Cài đặt hệ thống"};const pageLabel=pageNames[path]||path;fetch("/api/audit",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({user:current?.name||"Người dùng",role:current?.role||"—",action:"Truy cập",page:pageLabel,target:pageLabel,detail:"Mở page"})}).catch(()=>{});
    window.addEventListener("popstate", syncTab);
    return () => window.removeEventListener("popstate", syncTab);
  }, [path]);
  const renderLink = ([url, label, Icon]: (typeof links)[number]) => (
    <Link key={url} href={url} className={`nav-item ${path === url ? "active" : ""}`}>
      <Icon size={18} />
      <span>{label}</span>
    </Link>
  );
  const isAdmin = user.role === "Super Admin" || user.role === "Admin";
  useEffect(() => {
    const isMobile = window.innerWidth <= 700;
    if (isMobile) {
      setCollapsed(true);
      return;
    }
    // Desktop always starts expanded so page names remain visible after a mobile check.
    setCollapsed(false);
  }, []);
  const expanded = !collapsed || hovered;
  const toggleCollapsed = () => {
    const next = !collapsed;
    setCollapsed(next);
    // Clear the hover expansion immediately when the user explicitly
    // collapses the sidebar, even while the pointer is still over it.
    if (next) setHovered(false);
    localStorage.setItem("mediguard_sidebar_collapsed", String(next));
  };

  return (
    <aside className={`sidebar ${expanded ? "sidebar-expanded" : "sidebar-collapsed"}`} onMouseEnter={() => setHovered(true)} onMouseLeave={() => setHovered(false)}>
      <div className="brand">
        <div className="brand-mark brand-mark-image"><img src="/mediguard-icon.png" alt="MediGuard" /></div>
        <div><strong>MediGuard</strong><small>Medicine Management &amp; Expiry Monitoring System</small></div>
      </div>
      <button type="button" className="sidebar-toggle" onClick={toggleCollapsed} aria-label={collapsed ? "Mở sidebar" : "Thu gọn sidebar"}>{collapsed ? <ChevronRight size={15} /> : <ChevronLeft size={15} />}</button>
      <nav className="side-nav">
        {links.filter(([url]) => ["/dashboard", "/products", "/documents"].includes(url)).map(([url, label, Icon]) => {
          if (url !== "/products") return <Link key={url} href={url} className={`nav-item ${path === url ? "active" : ""}`}><Icon size={18} /><span>{label}</span></Link>;
          return <div key={url} className="nav-tree"><a href="/products" className={`nav-item ${path === url && selectedProductTab === "expiry" ? "active" : ""}`}><Icon size={18} /><span>{label}</span></a><div className="nav-submenu">{productChildren.map(([childUrl, childLabel]) => <a key={childUrl} href={childUrl} className={`nav-subitem ${selectedProductTab === childUrl.split("=")[1] ? "active" : ""}`}>{childLabel}</a>)}</div></div>;
        })}
        {isAdmin && <>
          <span className="nav-label admin-label">QUẢN TRỊ</span>
          <Link href="/suppliers" className={`nav-item ${path === "/suppliers" ? "active" : ""}`}><Database size={18} /><span>Nhà cung cấp</span></Link>
          <Link href="/alerts" className={`nav-item ${path === "/alerts" ? "active" : ""}`}><Database size={18} /><span>Hiệu quả nhân viên</span></Link>
          {links.filter(([url]) => url.startsWith("/admin")).map(([url, label, Icon]) => (
            <Link key={url} href={url} className={`nav-item ${path === url ? "active" : ""}`}>
              <Icon className={url === "/admin/users" ? "sidebar-users-icon" : undefined} size={18} />
              <span>{label}</span>
            </Link>
          ))}
        </>}
      </nav>
      <div className="sidebar-user">
        <div className="avatar">{user.name.slice(0, 2).toUpperCase()}</div>
        <div><b>{user.name}</b><small>{user.role}</small></div>
  <button type="button" title="Đăng xuất" onClick={async () => { localStorage.removeItem("mediguard_user"); await fetch("/api/logout", { method: "POST" }); router.push("/login"); }}><LogOut size={16} /></button>
      </div>
    </aside>
  );
}














