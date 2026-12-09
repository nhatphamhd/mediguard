"use client";
import {
  useEffect,
  useMemo,
  useState,
  type ChangeEvent,
  type FormEvent,
} from "react";
import * as XLSX from "xlsx-js-style";
import { ASSIGNMENT_ROWS_EVENT, deriveEmployeeRows, INVENTORY_SUMMARY_EVENT, readAssignmentRows, readInventorySummary, type InventorySummaryState } from "@/lib/inventory-context";
type EffectivenessData = { headers: string[]; rows: (string | number)[][] };
type Preview = { row: (string | number)[]; errors: string[] };
const sizes = [20, 50, 100];
const effectivenessHeaders = ["Nhân viên", "Tổ", "Số dòng được giao", "Giảm tồn", "Đứng yên", "Tăng tồn", "Chưa đủ dữ liệu", "Tỷ lệ giảm / đủ dữ liệu", "Giá trị giảm liên quan (VNĐ)", "Nhiệm vụ hoàn thành", "Chưa đánh giá"];
export default function EmployeeEffectiveness() {
  const [data, setData] = useState<EffectivenessData>({
      headers: effectivenessHeaders,
      rows: [],
    }),
    [assignmentRows, setAssignmentRows] = useState<(string | number)[][]>([]),
    [inventorySummary, setInventorySummary] = useState<InventorySummaryState | null>(null),
    [query, setQuery] = useState(""),
    [column, setColumn] = useState("all"),
    [page, setPage] = useState(1),
    [size, setSize] = useState(20),
    [selected, setSelected] = useState<Set<number>>(new Set()),
    [detail, setDetail] = useState<{
      row: (string | number)[];
      index: number;
    } | null>(null),
    [tab, setTab] = useState<"info" | "edit">("info"),
    [draft, setDraft] = useState<(string | number)[]>([]),
    [confirm, setConfirm] = useState<"save" | "delete" | null>(null),
    [toast, setToast] = useState(""),
    [loading, setLoading] = useState(true),
    [error, setError] = useState("");
  const [showAdd, setShowAdd] = useState(false),
    [newRow, setNewRow] = useState<Record<string, string>>({}),
    [preview, setPreview] = useState<Preview[]>([]),
    [errorsOnly, setErrorsOnly] = useState(false),
    [progress, setProgress] = useState<number | null>(null),
    [importResult, setImportResult] = useState<{
      success: number;
      errors: number;
    } | null>(null);
  useEffect(() => {
    fetch("/api/employee-effectiveness", { cache: "no-store" })
      .then(async (response) => {
        const r = await response.json();
        if (!response.ok) {
          // The employee table can be derived from assignments. Keep the tab
          // usable when the optional persisted summary endpoint is unavailable.
          if (response.status === 401 || response.status === 403) return null;
          throw Error(r.error || "Không thể tải hiệu quả nhân viên");
        }
        return r;
      })
      .then((r) => {
        if (!r) return;
        setData({
          ...r,
          headers: r.headers.map((h: string) =>
            h.replace(/\s*\(tự động\)\s*$/i, ""),
          ),
        });
      })
      .catch((e) => setError(e.message))
      .finally(() => setLoading(false));
    const syncAssignmentRows = () => {
      const cached = readAssignmentRows();
      if (cached.length) setAssignmentRows(cached);
    };
    syncAssignmentRows();
    window.addEventListener(ASSIGNMENT_ROWS_EVENT, syncAssignmentRows);
    if (!readAssignmentRows().length) {
      fetch("/api/assignment", { cache: "no-store" })
        .then((r) => r.json())
        .then((r) => { if (Array.isArray(r.rows)) setAssignmentRows(r.rows); })
        .catch(() => setAssignmentRows([]));
    }
    return () => window.removeEventListener(ASSIGNMENT_ROWS_EVENT, syncAssignmentRows);
  }, []);
  useEffect(() => {
    const syncInventorySummary = () => setInventorySummary(readInventorySummary());
    syncInventorySummary();
    window.addEventListener(INVENTORY_SUMMARY_EVENT, syncInventorySummary);
    window.addEventListener("storage", syncInventorySummary);
    return () => {
      window.removeEventListener(INVENTORY_SUMMARY_EVENT, syncInventorySummary);
      window.removeEventListener("storage", syncInventorySummary);
    };
  }, []);
  const viewRows = useMemo(() => {
    if (!assignmentRows.length) return data.rows;
    const derived = deriveEmployeeRows(
      assignmentRows,
      inventorySummary?.hasData ? inventorySummary : null,
      data.headers,
    );
    // A selected date range is authoritative: rows outside the dashboard
    // result must not remain visible. Before a lookup, use the stored employee
    // table; if it is empty, show a baseline aggregation from assignments.
    if (inventorySummary?.hasData) return derived;
    return data.rows.length ? data.rows : derived;
  }, [data.rows, data.headers, assignmentRows, inventorySummary]);
  useEffect(() => {
    if (toast) {
      const t = setTimeout(() => setToast(""), 2500);
      return () => clearTimeout(t);
    }
  }, [toast]);
  useEffect(() => {
    if (importResult) {
      const t = setTimeout(() => setImportResult(null), 2000);
      return () => clearTimeout(t);
    }
  }, [importResult]);
  useEffect(() => {
    if (!detail) return;
    const closeOutside = (event: MouseEvent) => {
      const target = event.target as HTMLElement;
      if (
        !target.closest(
          ".employee-card .assignment-table-wrap,.employee-card .assignment-pagination,.employee-detail-panel,.assignment-save-modal,.assignment-add-modal",
        )
      )
        setDetail(null);
    };
    document.addEventListener("click", closeOutside);
    return () => document.removeEventListener("click", closeOutside);
  }, [detail]);
  useEffect(() => {
    if (!detail) return;
    const syncDetailPosition = () => {
      const header = document.querySelector(
        ".employee-card .assignment-search-toolbar",
      ) as HTMLElement | null;
      if (header) {
        const top = Math.max(16, header.getBoundingClientRect().top);
        document.documentElement.style.setProperty(
          "--employee-detail-top",
          `${top}px`,
        );
      }
    };
    syncDetailPosition();
    window.addEventListener("scroll", syncDetailPosition, true);
    window.addEventListener("resize", syncDetailPosition);
    return () => {
      window.removeEventListener("scroll", syncDetailPosition, true);
      window.removeEventListener("resize", syncDetailPosition);
      document.documentElement.style.removeProperty("--employee-detail-top");
    };
  }, [detail]);
  useEffect(() => {
    const card = document.querySelector(".employee-card");
    if (!card || !data.headers.length) return;
    document.querySelector(".employee-live-charts")?.remove();
    const wrap = document.createElement("div");
    wrap.className = "employee-live-charts";
    const teamIndex = data.headers.findIndex((h) => /tổ/i.test(h));
    const numeric = data.headers
      .map((h, i) => ({ h, i }))
      .filter(
        (x) =>
          x.i > 0 &&
          viewRows.some(
            (r) =>
              String(r[x.i] ?? "").trim() !== "" &&
              Number.isFinite(Number(String(r[x.i]).replace(/,/g, ""))),
          ),
      )
      .slice(0, 4);
    const groups = new Map<string, number>();
    if (teamIndex >= 0)
      viewRows.forEach((r) => {
        const k =
          String(r[teamIndex] ?? "Chưa phân loại").trim() || "Chưa phân loại";
        groups.set(k, (groups.get(k) || 0) + 1);
      });
    const max = Math.max(1, ...Array.from(groups.values()));
    wrap.innerHTML = `<div class="employee-chart-card"><h3>Phân bổ nhân viên theo tổ</h3><div class="employee-chart-bars">${Array.from(
      groups.entries(),
    )
      .sort((a, b) => b[1] - a[1])
      .map(
        ([k, v]) =>
          `<div class="employee-chart-row"><span title="${k}">${k}</span><div><i style="width:${Math.max(4, (v / max) * 100)}%"></i></div><b>${v}</b></div>`,
      )
      .join(
        "",
      )}</div></div><div class="employee-chart-card"><h3>Chỉ số thực tế trong bảng</h3><div class="employee-chart-metrics">${numeric
      .map(({ h, i }) => {
        const total = viewRows.reduce(
          (s, r) => s + (Number(String(r[i] ?? "").replace(/,/g, "")) || 0),
          0,
        );
        return `<div><span>${h}</span><strong>${new Intl.NumberFormat("vi-VN").format(total)}</strong></div>`;
      })
      .join("")}</div></div>`;
    card.parentElement?.insertBefore(wrap, card);
    return () => wrap.remove();
  }, [data.headers, viewRows]);
  useEffect(() => {
    const charts = document.querySelector(".employee-live-charts");
    if (!charts || !data.headers.length) return;
    charts.querySelector(".employee-ranking-card")?.remove();
    const employeeIndex = data.headers.findIndex((h) =>
        /nhân viên|nhan vien/i.test(h),
      ),
      teamIndex = data.headers.findIndex((h) => /tổ/i.test(h)),
      assignedIndex = data.headers.findIndex((h) =>
        /số dòng được giao|so dong duoc giao/i.test(h),
      );
    if (employeeIndex < 0 || teamIndex < 0 || assignedIndex < 0) return;
    const rows = viewRows
        .map((r) => ({
          employee: String(r[employeeIndex] ?? "—"),
          team: String(r[teamIndex] ?? "—"),
          count: Number(String(r[assignedIndex] ?? 0).replace(/,/g, "")) || 0,
        }))
        .sort((a, b) => b.count - a.count),
      total = rows.reduce((s, r) => s + r.count, 0) || 1,
      topRows = rows.slice(0, 5),
      max = Math.max(1, ...rows.map((r) => r.count)),
      step = Math.max(10, Math.ceil(max / 5 / 10) * 10),
      axisMax = step * 5,
      card = document.createElement("div");
    card.className = "employee-chart-card employee-ranking-card";
    card.innerHTML = `<h3>Khối lượng được giao theo nhân viên</h3><div class="employee-ranking-table"><div class="employee-ranking-head"><span>Nhân viên</span><span>Tổ</span><span>Biểu đồ số dòng</span><span>Số dòng</span><span>Tỷ lệ</span></div>${topRows.map((r) => `<div class="employee-ranking-row"><span>${r.employee}</span><span>${r.team}</span><div class="employee-ranking-bar"><i style="width:${Math.max(4, (r.count / axisMax) * 100)}%"></i></div><b>${new Intl.NumberFormat("vi-VN").format(r.count)}</b><strong>${((r.count / total) * 100).toFixed(1)}%</strong></div>`).join("")}</div>`;
    charts.appendChild(card);
    return () => card.remove();
  }, [data.headers, viewRows]);
  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return viewRows.filter(
      (row) =>
        !q ||
        (column === "all"
          ? row.some((v) => String(v).toLowerCase().includes(q))
          : String(row[Number(column)] ?? "")
              .toLowerCase()
              .includes(q)),
    );
  }, [viewRows, query, column]);
  const pages = Math.max(1, Math.ceil(filtered.length / size)),
    current = Math.min(page, pages),
    visible = filtered.slice((current - 1) * size, current * size),
    nums = visible.map((_, i) => (current - 1) * size + i + 1),
    all = nums.length > 0 && nums.every((n) => selected.has(n));
  useEffect(() => setPage(1), [query, column, size]);
  const styledSheet = (
    rows: (string | number)[][],
    name: string,
    file: string,
  ) => {
    const ws = XLSX.utils.aoa_to_sheet(rows);
    ws["!cols"] = data.headers.map((h) => ({
      wch: Math.max(14, Math.min(42, h.length + 8)),
    }));
    ws["!freeze"] = { xSplit: 0, ySplit: 1 };
    data.headers.forEach((_, i) => {
      const c = ws[XLSX.utils.encode_cell({ r: 0, c: i })];
      if (c)
        c.s = {
          fill: { fgColor: { rgb: "0F7F78" } },
          font: { bold: true, color: { rgb: "FFFFFF" } },
          alignment: {
            horizontal: "center",
            vertical: "center",
            wrapText: true,
          },
        };
    });
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, name);
    XLSX.writeFile(wb, file);
  };
  const exportData = () =>
    styledSheet(
      [data.headers, ...filtered],
      "Hieu qua nhan vien",
      "hieu-qua-nhan-vien.xlsx",
    );
  const downloadTemplate = () =>
    styledSheet([data.headers], "Mau hieu qua", "mau-hieu-qua-nhan-vien.xlsx");
  const importRows = (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (!file) return;
    setProgress(0);
    const reader = new FileReader();
    reader.onprogress = (e) => {
      if (e.lengthComputable)
        setProgress(Math.round((e.loaded / e.total) * 100));
    };
    reader.onload = () => {
      setProgress(100);
      setTimeout(() => setProgress(null), 2000);
      const wb = XLSX.read(reader.result, { type: "array" }),
        sheet = wb.Sheets[wb.SheetNames[0]],
        rows = XLSX.utils
          .sheet_to_json<(string | number)[]>(sheet, {
            header: 1,
            defval: "",
            raw: true,
          })
          .slice(1)
          .filter((r) => r.some(Boolean)),
        existing = new Set(
          data.rows.map((r) =>
            String(r[0] ?? "")
              .trim()
              .toLowerCase(),
          ),
        ),
        seen = new Set<string>();
      setPreview(
        rows.map((raw) => {
          const row = data.headers.map((_, i) => raw[i] ?? ""),
            key = String(row[0] ?? "")
              .trim()
              .toLowerCase(),
            errors = [
              !key ? "Thiếu dữ liệu bắt buộc ở cột đầu tiên" : "",
              existing.has(key) || seen.has(key) ? "Trùng dữ liệu" : "",
            ].filter(Boolean);
          seen.add(key);
          return { row, errors };
        }),
      );
      setErrorsOnly(false);
    };
    reader.readAsArrayBuffer(file);
  };
  const recalc = (row: (string | number)[], index: number, old: Preview[]) => {
    const key = String(row[0] ?? "")
        .trim()
        .toLowerCase(),
      existing = new Set(
        data.rows.map((r) =>
          String(r[0] ?? "")
            .trim()
            .toLowerCase(),
        ),
      ),
      seen = new Set(
        old.map((p, i) =>
          i === index
            ? ""
            : String(p.row[0] ?? "")
                .trim()
                .toLowerCase(),
        ),
      );
    return [
      !key ? "Thiếu dữ liệu bắt buộc ở cột đầu tiên" : "",
      existing.has(key) || seen.has(key) ? "Trùng dữ liệu" : "",
    ].filter(Boolean);
  };
  const submitAdd = async (event: FormEvent) => {
    event.preventDefault();
    if (preview.length) {
      const valid = preview.filter((p) => !p.errors.length).map((p) => p.row);
      await Promise.all(valid.map((row) => fetch("/api/employee-effectiveness", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ row }) })));
      setData((p) => ({ ...p, rows: [...p.rows, ...valid] }));
      fetch("/api/audit", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          user:
            JSON.parse(localStorage.getItem("mediguard_user") || "null")
              ?.name || "Người dùng",
          role:
            JSON.parse(localStorage.getItem("mediguard_user") || "null")
              ?.role || "—",
          action: "Nhập dữ liệu",
          page: "Hiệu quả nhân viên",
          target: "Bảng hiệu quả nhân viên",
          detail: "Nhập dữ liệu hàng loạt",
        }),
      }).catch(() => {});
      setImportResult({
        success: valid.length,
        errors: preview.length - valid.length,
      });
      setPreview([]);
      setShowAdd(false);
      return;
    }
    if (!String(newRow[data.headers[0]] ?? "").trim()) {
      const el = document.querySelector(
        ".employee-add-grid input",
      ) as HTMLInputElement | null;
      el?.classList.add("assignment-required-error");
      el?.focus();
      setToast(`${data.headers[0] || "Trường đầu tiên"} là bắt buộc`);
      setTimeout(() => el?.classList.remove("assignment-required-error"), 2500);
      return;
    }
    const newEmployeeRow = data.headers.map((h) => newRow[h] ?? "");
    await fetch("/api/employee-effectiveness", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ row: newEmployeeRow }) });
    setData((p) => ({
      ...p,
      rows: [...p.rows, newEmployeeRow],
    }));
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
        action: "Tạo dữ liệu",
        page: "Hiệu quả nhân viên",
        target: "Bảng hiệu quả nhân viên",
        detail: "Thêm nhân viên mới",
      }),
    }).catch(() => {});
    setNewRow({});
    setShowAdd(false);
    setImportResult({ success: 1, errors: 0 });
  };
  const remove = () => {
    void Promise.all(Array.from(selected).map((index) => { const row = data.rows[index - 1]; return fetch("/api/employee-effectiveness", { method: "DELETE", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ employee: row?.[0], team: row?.[1] }) }); }));
    setData((p) => ({
      ...p,
      rows: p.rows.filter((_, i) => !selected.has(i + 1)),
    }));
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
        action: "Xóa dữ liệu",
        page: "Hiệu quả nhân viên",
        target: "Bảng hiệu quả nhân viên",
        detail: "Xóa các dòng đã chọn",
      }),
    }).catch(() => {});
    setSelected(new Set());
    setConfirm(null);
    setToast("Đã xóa dữ liệu thành công");
  };
  const save = () => {
    if (!detail) return;
    void fetch("/api/employee-effectiveness", { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ row: draft, old_employee: detail.row[0], old_team: detail.row[1] }) });
    setData((p) => ({
      ...p,
      rows: p.rows.map((r, i) => (i === detail.index - 1 ? draft : r)),
    }));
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
        action: "Cập nhật",
        page: "Hiệu quả nhân viên",
        target: "Bảng hiệu quả nhân viên",
        detail: "Sửa thông tin nhân viên",
      }),
    }).catch(() => {});
    setDetail({ ...detail, row: draft });
    setConfirm(null);
    setTab("info");
    setToast("Lưu thay đổi thành công");
  };
  return (
      <div className="relative assignment-page space-y-4">
       <div className="assignment-page-heading">
        <h1 className="assignment-page-title">Hiệu quả nhân viên</h1>
       </div>
      <section
        className="chart-card rounded-xl border border-slate-200 bg-white shadow-sm employee-card"
        style={{ marginRight: detail ? "350px" : undefined }}
      >
        <div className="assignment-search-toolbar">
          <select value={column} onChange={(e) => setColumn(e.target.value)}>
            <option value="all">Tất cả các cột</option>
            {data.headers.map((h, i) => (
              <option key={h} value={i}>
                {h}
              </option>
            ))}
          </select>
          <input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Nhập nội dung cần tìm..."
          />
          {selected.size > 0 && (
            <div className="assignment-selection-status">
              <button
                className="assignment-delete-selected"
                onClick={() => setConfirm("delete")}
              >
                Xóa {selected.size} dòng
              </button>
              <button
                className="assignment-clear-selected"
                onClick={() => setSelected(new Set())}
              >
                Bỏ chọn
              </button>
            </div>
          )}
          <button
            className="assignment-toolbar-button primary"
            onClick={() => setShowAdd(true)}
          >
            + Thêm dữ liệu
          </button>
          <button className="assignment-toolbar-button" onClick={exportData}>
            ↓ Export data
          </button>
        </div>
        {loading && (
          <p className="p-6 text-sm text-slate-500">Đang tải dữ liệu...</p>
        )}
        {error && <p className="p-6 text-sm text-red-600">{error}</p>}
        {!loading && !error && (
          <>
            <div className="assignment-table-wrap">
              <table className="dashboard-detail-table assignment-table w-full text-left text-sm">
                <thead>
                  <tr>
                    <th className="assignment-serial-header">
                      <input
                        type="checkbox"
                        checked={all}
                        onChange={() =>
                          setSelected((p) =>
                            all
                              ? new Set(
                                  Array.from(p).filter(
                                    (n) => !nums.includes(n),
                                  ),
                                )
                              : new Set([...p, ...nums]),
                          )
                        }
                      />
                    </th>
                    {data.headers.map((h) => (
                      <th key={h}>{h}</th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {visible.map((row, i) => {
                    const n = (current - 1) * size + i + 1;
                    return (
                      <tr
                        key={n}
                        onClick={() => {
                          setDetail({ row, index: n });
                          setDraft([...row]);
                          setTab("info");
                        }}
                      >
                        <td
                          className="assignment-serial-cell"
                          onClick={(e) => e.stopPropagation()}
                        >
                          <span className="assignment-serial-number">{n}</span>
                          <input
                            type="checkbox"
                            checked={selected.has(n)}
                            onChange={() =>
                              setSelected((p) => {
                                const x = new Set(p);
                                x.has(n) ? x.delete(n) : x.add(n);
                                return x;
                              })
                            }
                          />
                        </td>
                        {row.map((v, j) => (
                          <td key={j}>{v}</td>
                        ))}
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
            <div className="assignment-pagination">
              <span>
                Hiển thị {filtered.length ? (current - 1) * size + 1 : 0}–
                {Math.min(current * size, filtered.length)} trong{" "}
                {filtered.length} dòng
              </span>
              <label>
                Số dòng
                <select
                  value={size}
                  onChange={(e) => setSize(Number(e.target.value))}
                >
                  {sizes.map((s) => (
                    <option key={s}>{s}</option>
                  ))}
                </select>
              </label>
              <div className="assignment-page-numbers">
                <button disabled={current === 1} onClick={() => setPage(1)}>
                  «
                </button>
                <button
                  disabled={current === 1}
                  onClick={() => setPage(current - 1)}
                >
                  ‹
                </button>
                {(pages <= 5
                  ? [...Array(pages)].map((_, i) => i + 1)
                  : current <= 3
                    ? [1, 2, 3, "…", pages]
                    : current >= pages - 2
                      ? [1, "…", pages - 2, pages - 1, pages]
                      : [1, "…", current, "…", pages]
                ).map((item, index) =>
                  item === "…" ? (
                    <span key={`ellipsis-${index}`}>…</span>
                  ) : (
                    <button
                      key={item}
                      className={current === item ? "current" : ""}
                      onClick={() => setPage(item as number)}
                    >
                      {item}
                    </button>
                  ),
                )}
                <button
                  disabled={current === pages}
                  onClick={() => setPage(current + 1)}
                >
                  ›
                </button>
                <button
                  disabled={current === pages}
                  onClick={() => setPage(pages)}
                >
                  »
                </button>
              </div>
            </div>
          </>
        )}
      </section>
      {detail && (
        <aside className="assignment-detail-panel employee-detail-panel">
          <div className="assignment-detail-heading">
            <div>
              <span>Chi tiết hiệu quả nhân viên</span>
              <h3>Nhân viên: {String(detail.row[0] || "—")}</h3>
            </div>
            <button onClick={() => setDetail(null)}>×</button>
          </div>
          <div className="assignment-detail-tabs">
            <button
              className={tab === "info" ? "active" : ""}
              onClick={() => setTab("info")}
            >
              Thông tin
            </button>
            <button
              className={tab === "edit" ? "active" : ""}
              onClick={() => setTab("edit")}
            >
              Edit
            </button>
          </div>
          {tab === "info" ? (
            <div className="assignment-detail-fields">
              {data.headers.map((h, i) => (
                <div key={h}>
                  <span>{h}</span>
                  <b>{String(detail.row[i] ?? "—")}</b>
                </div>
              ))}
            </div>
          ) : (
            <div className="assignment-edit-fields">
              {data.headers.map((h, i) => (
                <label key={h}>
                  {h}
                  <input
                    value={String(draft[i] ?? "")}
                    onChange={(e) =>
                      setDraft((p) =>
                        p.map((v, j) => (j === i ? e.target.value : v)),
                      )
                    }
                  />
                </label>
              ))}
            </div>
          )}
          {tab === "edit" && (
            <div className="assignment-detail-save-footer">
              <button onClick={() => setConfirm("save")}>Lưu thay đổi</button>
            </div>
          )}
        </aside>
      )}
      {showAdd && (
        <div className="assignment-add-modal" role="dialog" aria-modal="true">
          <form className="assignment-add-dialog" onSubmit={submitAdd}>
            <header>
              <h3>Thêm dữ liệu hiệu quả nhân viên</h3>
              <button type="button" onClick={() => setShowAdd(false)}>
                ×
              </button>
            </header>
            <div className="assignment-add-tools">
              <button
                type="button"
                className="assignment-toolbar-button template-button"
                onClick={downloadTemplate}
              >
                ↓ Tải file mẫu
              </button>
              <label className="assignment-file-button import-button">
                ↑ Import Excel
                <input type="file" accept=".xlsx,.xls" onChange={importRows} />
              </label>
            </div>
            {progress !== null && (
              <div
                className={`assignment-import-progress ${progress === 100 ? "success" : ""}`}
              >
                <div>
                  <span>
                    {progress === 100
                      ? "Import thành công"
                      : "Đang import dữ liệu..."}
                  </span>
                  <b>{progress}%</b>
                </div>
                <div className="assignment-import-progress-track">
                  <span style={{ width: `${progress}%` }} />
                </div>
              </div>
            )}
            {preview.length > 0 && (
              <div className="assignment-import-preview">
                <div className="assignment-import-summary">
                  <span className="valid">
                    Hợp lệ: {preview.filter((p) => !p.errors.length).length}
                  </span>
                  <button
                    type="button"
                    className="import-error-filter"
                    onClick={() => setErrorsOnly(!errorsOnly)}
                  >
                    Lỗi: {preview.filter((p) => p.errors.length).length}
                  </button>
                  <span>Tổng: {preview.length} dòng</span>
                </div>
                <div className="assignment-import-all-rows">
                  <table>
                    <thead>
                      <tr>
                        <th>Dòng</th>
                        <th>Trạng thái</th>
                        <th>Chi tiết lỗi</th>
                        {data.headers.map((h) => (
                          <th key={h}>{h}</th>
                        ))}
                      </tr>
                    </thead>
                    <tbody>
                      {preview
                        .map((p, i) => ({ p, i }))
                        .filter((x) => !errorsOnly || x.p.errors.length)
                        .map(({ p, i }) => (
                          <tr
                            key={i}
                            className={
                              p.errors.length ? "has-error" : "is-valid"
                            }
                          >
                            <td>{i + 1}</td>
                            <td>{p.errors.length ? "Lỗi" : "Hợp lệ"}</td>
                            <td className="import-error-detail">
                              {p.errors.join("; ")}
                            </td>
                            {data.headers.map((h, j) => (
                              <td key={h}>
                                {p.errors.length ? (
                                  <input
                                    value={String(p.row[j] ?? "")}
                                    onChange={(e) =>
                                      setPreview((old) =>
                                        old.map((x, k) =>
                                          k === i
                                            ? {
                                                row: x.row.map((v, n) =>
                                                  n === j ? e.target.value : v,
                                                ),
                                                errors: recalc(
                                                  x.row.map((v, n) =>
                                                    n === j
                                                      ? e.target.value
                                                      : v,
                                                  ),
                                                  i,
                                                  old,
                                                ),
                                              }
                                            : x,
                                        ),
                                      )
                                    }
                                  />
                                ) : (
                                  <span>{String(p.row[j] ?? "")}</span>
                                )}
                              </td>
                            ))}
                          </tr>
                        ))}
                    </tbody>
                  </table>
                </div>
              </div>
            )}
            <div className="employee-add-grid assignment-add-grid">
              {data.headers.map((h) => (
                <label key={h}>
                  <span>{h}</span>
                  <input
                    value={newRow[h] ?? ""}
                    onChange={(e) =>
                      setNewRow((p) => ({ ...p, [h]: e.target.value }))
                    }
                  />
                </label>
              ))}
            </div>
            <div className="assignment-add-actions">
              <button
                type="button"
                className="assignment-toolbar-button"
                onClick={() => setShowAdd(false)}
              >
                Hủy
              </button>
              <button
                type="submit"
                className="assignment-toolbar-button primary"
              >
                {preview.length ? "Xác nhận thêm dữ liệu" : "Thêm dữ liệu"}
              </button>
            </div>
          </form>
        </div>
      )}
      {confirm && (
        <div className="assignment-save-modal employee-confirm-modal">
          <div className="assignment-save-dialog">
            <div className="assignment-save-icon">!</div>
            <h3>
              {confirm === "delete"
                ? "Xác nhận xóa dữ liệu"
                : "Xác nhận lưu thay đổi"}
            </h3>
            <p>
              {confirm === "delete"
                ? `Bạn có muốn xóa ${selected.size} dòng đã chọn không?`
                : "Bạn có muốn lưu thay đổi không?"}
            </p>
            <div>
              <button onClick={() => setConfirm(null)}>Hủy</button>
              <button
                className={
                  confirm === "delete" ? "assignment-confirm-delete" : ""
                }
                onClick={confirm === "delete" ? remove : save}
              >
                Xác nhận
              </button>
            </div>
          </div>
        </div>
      )}
      {(toast || importResult) && (
        <div className="assignment-import-toast" role="status">
          {importResult ? (
            <>
              <strong>Thêm dữ liệu hoàn tất</strong>
              <span className="success">
                Thành công: {importResult.success} dòng
              </span>
              <span className="error">Lỗi: {importResult.errors} dòng</span>
            </>
          ) : (
            toast
          )}
        </div>
      )}
    </div>
  );
}

