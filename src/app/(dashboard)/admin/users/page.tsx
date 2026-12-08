"use client";
import { FormEvent, useEffect, useState } from "react";
type Role = "Admin" | "Member" | "View-only" | "Report Admin";
type User = {
  id: number;
  name: string;
  password: string;
  role: Role;
  status: "Hoạt động" | "Tạm khóa";
  permissions: string[];
};
const pages = [
  "Tổng quan",
  "Tra cứu thuốc / tồn kho",
  "Quản lý thuốc cận hạn",
  "Phân công tổ",
  "Hiệu quả nhân viên",
  "Nhà cung cấp",
  "Nhật ký hoạt động",
  "Cài đặt hệ thống",
  "Quản trị viên / Phân quyền",
];
const adminPages = [
  "Nhà cung cấp",
  "Hiệu quả nhân viên",
  "Nhật ký hoạt động",
  "Cài đặt hệ thống",
  "Quản trị viên / Phân quyền",
];
const viewPages = [
  "Tổng quan",
  "Tra cứu thuốc / tồn kho",
  "Phân công tổ",
  "Quản lý thuốc cận hạn",
];
const reportPages = [...viewPages];
const key = "mediguard_admin_users";
const blank: Partial<User> = {
  name: "",
  password: "",
  role: "Member",
  status: "Hoạt động",
  permissions: [],
};
export default function Users() {
  const [users, setUsers] = useState<User[]>([]),
    [ready, setReady] = useState(false),
    [query, setQuery] = useState(""),
    [form, setForm] = useState<Partial<User> | null>(null),
    [confirm, setConfirm] = useState<number | null>(null),
    [toast, setToast] = useState(""),
    [errors, setErrors] = useState<{
      name?: string;
      password?: string;
      permissions?: string;
    }>({});
  const [canEdit, setCanEdit] = useState(true);
  useEffect(() => {
    (async () => {
      try {
        const r = await fetch("/api/admin-users");
        const server = await r.json();
        const local = JSON.parse(localStorage.getItem(key) || "null");
        const source =
          Array.isArray(local) && local.length > server.length ? local : server;
        const cleaned = source.filter(
          (x: { name?: string }) =>
            x.name?.trim().toLowerCase() !== "nguyễn minh anh",
        );
        setUsers(cleaned);
        localStorage.setItem(key, JSON.stringify(cleaned));
        const u = JSON.parse(localStorage.getItem("mediguard_user") || "null");
        setCanEdit(!u || u.role === "Admin" || u.role === "Super Admin");
      } catch {
      } finally {
        setReady(true);
      }
    })();
  }, []);
  useEffect(() => {
    if (ready) {
      localStorage.setItem(key, JSON.stringify(users));
    }
  }, [users, ready]);
  const openNew = () => {
    setErrors({});
    setForm({
      ...blank,
      permissions: pages.filter((p) => !adminPages.includes(p)),
    });
  };
  const openEdit = (u: User) => {
    setErrors({});
    setForm({ ...u, permissions: [...u.permissions] });
  };
  const save = (e: FormEvent) => {
    e.preventDefault();
    if (!form) return;
    const nextErrors: {
      name?: string;
      password?: string;
      permissions?: string;
    } = {};
    if (!form?.name?.trim()) nextErrors.name = "Tên đăng nhập là bắt buộc";
    if (!form?.id && !form?.password)
      nextErrors.password = "Mật khẩu là bắt buộc";
    else if (!form?.id && (form.password || "").length < 8)
      nextErrors.password = "Mật khẩu phải có ít nhất 8 ký tự";
    if (form && form.role !== "Admin" && !(form.permissions || []).length)
      nextErrors.permissions = "Vui lòng chọn ít nhất một quyền truy cập";
    if (Object.keys(nextErrors).length) {
      setErrors(nextErrors);
      return;
    }
    setErrors({});
    const item: User = {
      id: form.id || Date.now(),
      name: form.name || "",
      password: form.password || "",
      role: (form.role || "Member") as Role,
      status: (form.status || "Hoạt động") as User["status"],
      permissions: form.role === "Admin" ? pages : form.permissions || [],
    };
    void fetch("/api/admin-users", { method: form.id ? "PUT" : "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(item) });
    setUsers((old) =>
      form.id ? old.map((u) => (u.id === form.id ? item : u)) : [...old, item],
    );
    fetch("/api/audit", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        user:
          JSON.parse(localStorage.getItem("mediguard_user") || "null")?.name ||
          "Người dùng",
        role:
          JSON.parse(localStorage.getItem("mediguard_user") || "null")?.role ||
          "—",
        action: form.id ? "Cập nhật" : "Tạo dữ liệu",
        page: "Quản trị viên / Phân quyền",
        target: item.name,
        detail: form.id ? "Cập nhật thông tin tài khoản" : "Tạo tài khoản mới",
      }),
    }).catch(() => {});
    setForm(null);
    setToast("Đã lưu quản trị viên thành công");
  };
  useEffect(() => {
    if (toast) {
      const t = setTimeout(() => setToast(""), 2200);
      return () => clearTimeout(t);
    }
  }, [toast]);
  if (!ready)
    return (
      <div className="admin-page">
        <div className="admin-card" style={{ padding: 24 }}>
          Đang tải dữ liệu quản trị viên...
        </div>
      </div>
    );
  const filtered = users.filter((u) =>
    `${u.name} ${u.role} ${u.status}`
      .toLowerCase()
      .includes(query.toLowerCase()),
  );
  return (
    <div className="admin-page">
      <div className="admin-page-header">
        <span className="admin-eyebrow">QUẢN TRỊ HỆ THỐNG</span>
      </div>
      <section className="admin-chart-grid">
        <div className="admin-role-cards">
          <h3>Tài khoản theo vai trò</h3>
          <div className="admin-role-card-grid">
            {(["Admin", "Member", "View-only", "Report Admin"] as Role[]).map(
              (r) => (
                <div className="admin-role-card" key={r}>
                  <span>{r}</span>
                  <strong>{users.filter((u) => u.role === r).length}</strong>
                  <small>tài khoản</small>
                </div>
              ),
            )}
          </div>
        </div>
        <div className="admin-chart-card admin-page-access-chart">
          <h3>Quyền xem theo page</h3>
          {pages.map((p) => {
            const n = users.filter(
              (u) => u.role === "Admin" || u.permissions.includes(p),
            ).length;
            return (
              <div className="admin-chart-row" key={p}>
                <span>{p}</span>
                <i>
                  <b
                    style={{
                      width: `${users.length ? (n / users.length) * 100 : 0}%`,
                    }}
                  />
                </i>
                <strong>{n}</strong>
              </div>
            );
          })}
        </div>
        <div className="admin-chart-card admin-status-chart">
          <h3>Trạng thái tài khoản</h3>
          <div className="admin-donut-wrap">
            <div
              className="admin-donut"
              style={{
                background:
                  "conic-gradient(#22c55e 0deg " +
                  (users.length
                    ? (users.filter((u) => u.status === "Hoạt động").length /
                        users.length) *
                      360
                    : 0) +
                  "deg,#ef4444 " +
                  (users.length
                    ? (users.filter((u) => u.status === "Hoạt động").length /
                        users.length) *
                      360
                    : 0) +
                  "deg 360deg)",
              }}
            ></div>
            <div className="admin-donut-legend">
              <span>
                <i className="status-dot active" />
                Hoạt động{" "}
                <b>{users.filter((u) => u.status === "Hoạt động").length}</b>
              </span>
              <span>
                <i className="status-dot locked" />
                Tạm khóa{" "}
                <b>{users.filter((u) => u.status === "Tạm khóa").length}</b>
              </span>
            </div>
          </div>
        </div>
      </section>
      <section className="admin-card">
        <div className="admin-toolbar">
          <input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Tìm theo tên, vai trò hoặc trạng thái..."
          />
          {canEdit && (
            <button className="admin-primary" onClick={openNew}>
              + Thêm tài khoản
            </button>
          )}
        </div>
        <div className="admin-table-wrap">
          <table className="admin-table">
            <thead>
              <tr>
                <th>Tên đăng nhập</th>
                <th>Mật khẩu</th>
                <th>Vai trò</th>
                <th>Quyền truy cập</th>
                <th>Trạng thái</th>
                {canEdit && <th>Thao tác</th>}
              </tr>
            </thead>
            <tbody>
              {filtered.map((u) => (
                <tr key={u.id}>
                  <td>
                    <b>{u.name}</b>
                  </td>
                  <td>••••••••</td>
                  <td>
                    <span className={`role-pill ${u.role.toLowerCase()}`}>
                      {u.role}
                    </span>
                  </td>
                  <td>
                    {u.role === "Admin"
                      ? "Toàn quyền"
                      : u.role === "Report Admin"
                        ? "Xem + export"
                        : `${u.permissions.length} quyền`}
                  </td>
                  <td>
                    <span
                      className={
                        u.status === "Hoạt động" ? "status-on" : "status-off"
                      }
                    >
                      {u.status}
                    </span>
                  </td>
                  {canEdit && (
                    <td>
                      <button
                        className="admin-link"
                        onClick={() => openEdit(u)}
                      >
                        Sửa
                      </button>
                      {u.role !== "Admin" && (
                        <button
                          className="admin-link danger"
                          onClick={() => setConfirm(u.id)}
                        >
                          Xóa
                        </button>
                      )}
                    </td>
                  )}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
      {form && (
        <div className="admin-modal">
          <form className="admin-dialog admin-user-dialog" onSubmit={save}>
            <header>
              <span className="admin-eyebrow">TÀI KHOẢN & PHÂN QUYỀN</span>
              <button type="button" onClick={() => setForm(null)}>
                ×
              </button>
            </header>
            <label>
              Tên đăng nhập
              <input
                value={form.name || ""}
                onChange={(e) => setForm({ ...form, name: e.target.value })}
                className={errors.name ? "admin-field-error" : ""}
              />
              {errors.name && (
                <small className="admin-validation-error">{errors.name}</small>
              )}
            </label>
            <label>
              Mật khẩu
              <input
                type="text"
                value={form.password || ""}
                onChange={(e) => setForm({ ...form, password: e.target.value })}
                placeholder={
                  form.id ? "Để trống nếu không đổi" : "Nhập mật khẩu"
                }
                className={errors.password ? "admin-field-error" : ""}
              />
              {errors.password && (
                <small className="admin-validation-error">
                  {errors.password}
                </small>
              )}
            </label>
            <label>
              Vai trò
              <select
                value={form.role || "Member"}
                onChange={(e) => {
                  const role = e.target.value as Role;
                  setForm({
                    ...form,
                    role,
                    permissions:
                      role === "View-only"
                        ? viewPages
                        : role === "Report Admin"
                          ? reportPages
                          : pages.filter((p) => !adminPages.includes(p)),
                  });
                }}
              >
                <option>Admin</option>
                <option>Member</option>
                <option>View-only</option>
                <option>Report Admin</option>
              </select>
            </label>
            <label>
              Trạng thái
              <select
                value={form.status || "Hoạt động"}
                onChange={(e) =>
                  setForm({ ...form, status: e.target.value as User["status"] })
                }
              >
                <option>Hoạt động</option>
                <option>Tạm khóa</option>
              </select>
            </label>
            {form.role !== "Admin" && (
              <div className="form-permissions">
                <strong>Phân quyền</strong>
                <small>Chọn các quyền được phép truy cập</small>
                {errors.permissions && (
                  <small className="admin-validation-error">
                    {errors.permissions}
                  </small>
                )}
                <div className="view-only-help">
                  <div>
                    <b>Admin:</b> toàn quyền xem, thêm, sửa và xóa dữ liệu.
                  </div>
                  <div>
                    <b>Member:</b> sử dụng các page nghiệp vụ được cấp quyền.
                  </div>
                  <div>
                    <b>View-only:</b> chỉ xem dữ liệu, không được thêm, sửa hoặc
                    xóa.
                  </div>
                  <div>
                    <b>Report Admin:</b> kế thừa quyền xem và được export dữ
                    liệu ở các page nghiệp vụ, không truy cập khu vực quản trị.
                  </div>
                </div>
                {[
                  ...pages.filter((p) => !adminPages.includes(p)),
                  ...pages.filter((p) => adminPages.includes(p)),
                ].map((p) => (
                  <label key={p}>
                    <input
                      type="checkbox"
                      checked={
                        form.role === "View-only"
                          ? viewPages.includes(p)
                          : form.role === "Report Admin"
                            ? reportPages.includes(p)
                            : (form.permissions || []).includes(p)
                      }
                      disabled={
                        form.status === "Tạm khóa" ||
                        (form.role !== "Admin" && adminPages.includes(p)) ||
                        (form.role === "View-only" && !viewPages.includes(p)) ||
                        (form.role === "Report Admin" &&
                          !reportPages.includes(p))
                      }
                      onChange={() =>
                        setForm((f) => ({
                          ...f,
                          permissions: (f?.permissions || []).includes(p)
                            ? (f?.permissions || []).filter((x) => x !== p)
                            : [...(f?.permissions || []), p],
                        }))
                      }
                    />
                    <span>{p}</span>
                  </label>
                ))}
              </div>
            )}
            <footer>
              <button
                type="button"
                className="admin-secondary"
                onClick={() => setForm(null)}
              >
                Hủy
              </button>
              <button className="admin-primary">Lưu</button>
            </footer>
          </form>
        </div>
      )}
      {confirm && (
        <div className="admin-modal">
          <div className="admin-confirm">
            <h2>Xác nhận xóa</h2>
            <p>Bạn có chắc muốn xóa tài khoản này không?</p>
            <footer>
              <button
                className="admin-secondary"
                onClick={() => setConfirm(null)}
              >
                Hủy
              </button>
              <button
                className="admin-danger-button"
                onClick={() => {
                  void fetch("/api/admin-users", { method: "DELETE", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ id: confirm }) });
                  setUsers((old) => old.filter((u) => u.id !== confirm));
                  const deleted = users.find((u) => u.id === confirm);
                  fetch("/api/audit", {
                    method: "POST",
                    headers: { "Content-Type": "application/json" },
                    body: JSON.stringify({
                      user:
                        JSON.parse(
                          localStorage.getItem("mediguard_user") || "null",
                        )?.name || "Người dùng",
                      role:
                        JSON.parse(
                          localStorage.getItem("mediguard_user") || "null",
                        )?.role || "—",
                      action: "Xóa dữ liệu",
                      page: "Quản trị viên / Phân quyền",
                      target: deleted?.name || "Tài khoản",
                      detail: "Xóa tài khoản",
                    }),
                  }).catch(() => {});
                  setConfirm(null);
                  setToast("Đã xóa quản trị viên");
                }}
              >
                Xóa
              </button>
            </footer>
          </div>
        </div>
      )}
      {toast && <div className="admin-toast">{toast}</div>}
    </div>
  );
}
