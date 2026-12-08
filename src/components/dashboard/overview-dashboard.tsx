"use client";

import { useEffect, useMemo, useState } from "react";

type Dataset =
  | "medicines"
  | "assignments"
  | "employees"
  | "suppliers"
  | "replacements"
  | "audit";
type Item = { label: string; value: number; color: string };

const charts: { key: Dataset; title: string; color: string }[] = [
  { key: "medicines", title: "Thuốc cận hạn", color: "#0f8b8d" },
  { key: "assignments", title: "Phân công tổ", color: "#1685c4" },
  { key: "employees", title: "Hiệu quả nhân viên", color: "#e59b22" },
  { key: "suppliers", title: "Nhà cung cấp", color: "#20a06b" },
  { key: "replacements", title: "Thuốc thay thế", color: "#7a68c7" },
  { key: "audit", title: "Nhật ký hoạt động", color: "#d26b5f" },
];

export default function OverviewDashboard() {
  const [active, setActive] = useState<Dataset>("medicines");
  const [data, setData] = useState<Record<Dataset, any[]>>({
    medicines: [],
    assignments: [],
    employees: [],
    suppliers: [],
    replacements: [],
    audit: [],
  });
  useEffect(() => {
    const requests: [Dataset, string][] = [
      ["medicines", "/api/medicines"],
      ["assignments", "/api/assignment"],
      ["employees", "/api/employee-effectiveness"],
      ["suppliers", "/api/suppliers"],
      ["replacements", "/api/replacement-medicines"],
      ["audit", "/api/audit"],
    ];
    Promise.all(
      requests.map(
        async ([key, url]) =>
          [
            key,
            await fetch(url, { cache: "no-store" }).then((r) => r.json()),
          ] as const,
      ),
    )
      .then((results) =>
        setData((current) => {
          const next = { ...current };
          results.forEach(([key, value]) => {
            next[key] = Array.isArray(value)
              ? value
              : value.rows || value.suppliers || [];
          });
          return next;
        }),
      )
      .catch(() => {});
  }, []);
  const count = (key: Dataset) => data[key].length;
  const chartItems = useMemo((): Item[] => {
    if (active === "medicines") {
      const rows = data.medicines;
      return [
        {
          label: "≤ 30 ngày",
          value: rows.filter(
            (r) => Number(r.days_remaining ?? r.daysRemaining ?? 0) <= 30,
          ).length,
          color: "#e55353",
        },
        {
          label: "31–90 ngày",
          value: rows.filter(
            (r) =>
              Number(r.days_remaining ?? r.daysRemaining ?? 0) > 30 &&
              Number(r.days_remaining ?? r.daysRemaining ?? 0) <= 90,
          ).length,
          color: "#e7a928",
        },
        {
          label: "> 90 ngày",
          value: rows.filter(
            (r) => Number(r.days_remaining ?? r.daysRemaining ?? 0) > 90,
          ).length,
          color: "#23a276",
        },
      ];
    }
    if (active === "assignments") {
      const groups = new Map<string, number>();
      data.assignments.forEach((r) => {
        const key =
          String(r[10] ?? r.team_name ?? "Chưa phân công") || "Chưa phân công";
        groups.set(key, (groups.get(key) || 0) + 1);
      });
      return [...groups]
        .sort((a, b) => b[1] - a[1])
        .slice(0, 5)
        .map(([label, value]) => ({ label, value, color: "#1685c4" }));
    }
    if (active === "employees")
      return data.employees
        .slice(0, 5)
        .map((r) => ({
          label: String(r[0] ?? r.employee_name ?? "—"),
          value: Number(r[2] ?? r.assigned_rows ?? 0),
          color: "#e59b22",
        }));
    if (active === "suppliers")
      return [
        {
          label: "Đang sử dụng",
          value: data.suppliers.filter(
            (r) => r.active === true || r.active === 1,
          ).length,
          color: "#20a06b",
        },
        {
          label: "Ngừng sử dụng",
          value: data.suppliers.filter(
            (r) => !(r.active === true || r.active === 1),
          ).length,
          color: "#a9b9c3",
        },
      ];
    if (active === "replacements")
      return [
        {
          label: "Tổng thuốc thay thế",
          value: data.replacements.length,
          color: "#7a68c7",
        },
      ];
    return [
      { label: "Tổng nhật ký", value: data.audit.length, color: "#d26b5f" },
    ];
  }, [active, data]);
  const max = Math.max(...chartItems.map((item) => item.value), 1);
  const medicineKpis = [
    { label: "Tổng số thuốc", value: count("medicines"), color: "#0f8b8d" },
    { label: "Chưa có hạn dùng", value: data.assignments.filter((row) => !String(row[4] ?? "").trim()).length, color: "#d26b5f" },
    { label: "Cận hạn ≤ 30 ngày", value: data.assignments.filter((row) => Number(row[5] ?? 0) >= 0 && Number(row[5] ?? 0) <= 30).length, color: "#e59b22" },
    { label: "Mức ưu tiên cao", value: data.assignments.filter((row) => /^P[1-2]/i.test(String(row[6] ?? ""))).length, color: "#c65353" },
  ];
  const medicineCodes = Array.from(new Set(data.assignments.map((row) => String(row[0] ?? "")).filter(Boolean)));
  const missingExpiry = medicineCodes.filter((code) => { const row = data.assignments.find((item) => String(item[0] ?? "") === code); return !String(row?.[4] ?? "").trim(); }).length;
  const codeGroups = Object.entries(medicineCodes.reduce<Record<string, number>>((result, code) => { const key = code.slice(0, 7) || "Khác"; result[key] = (result[key] || 0) + 1; return result; }, {})).sort((a, b) => b[1] - a[1]).slice(0, 5);
  const assignmentPriority = Object.entries(data.assignments.reduce<Record<string, number>>((result, row) => { const key = String(row[6] ?? "Chưa phân loại") || "Chưa phân loại"; result[key] = (result[key] || 0) + 1; return result; }, {})).sort((a, b) => b[1] - a[1]).slice(0, 4);
  const assignmentTeams = Object.entries(data.assignments.reduce<Record<string, number>>((result, row) => { const key = String(row[10] ?? "Chưa phân công") || "Chưa phân công"; result[key] = (result[key] || 0) + 1; return result; }, {})).sort((a, b) => b[1] - a[1]).slice(0, 4);
  const employeeRanking = data.employees.slice(0, 5).map((row) => [String(row[0] ?? row.employee_name ?? "—"), Number(row[2] ?? row.assigned_rows ?? 0)] as [string, number]);
  const trackedCodes = Array.from(new Set(data.assignments.map((row) => String(row[0] ?? "")).filter(Boolean)));
  const inventoryKpis = [
    ["Số mã đang theo dõi", trackedCodes.length, "#1685c4"],
    ["Số mã giảm tồn", data.assignments.filter((row) => /^P[1-2]/i.test(String(row[6] ?? ""))).length, "#4d83bd"],
    ["Số mã đứng yên", data.assignments.filter((row) => /^P3/i.test(String(row[6] ?? ""))).length, "#94a3b8"],
    ["Số mã tăng tồn", data.assignments.filter((row) => /^P4/i.test(String(row[6] ?? ""))).length, "#96b746"],
  ] as const;
  return (
    <div className="overview-dashboard">
      <div className="admin-page-header">
        <div>
          <h1>Tổng quan</h1>
          <p>Tổng hợp biểu đồ và dữ liệu từ các page nghiệp vụ</p>
        </div>
      </div>
      <section className="overview-kpis">
        {medicineKpis.map((kpi) => (
          <button type="button" key={kpi.label} className="overview-kpi" onClick={() => setActive("medicines")}><span style={{ color: kpi.color }}>{kpi.value.toLocaleString("vi-VN")}</span><small>{kpi.label}</small></button>
        ))}
        {charts.slice(1).map((chart) => (
          <button
            type="button"
            key={chart.key}
            className={`overview-kpi ${active === chart.key ? "active" : ""}`}
            onClick={() => setActive(chart.key)}
          >
            <span style={{ color: chart.color }}>
              {count(chart.key).toLocaleString("vi-VN")}
            </span>
            <small>{chart.title}</small>
          </button>
        ))}
      </section>
      <section className="overview-domain-panels">
        <button type="button" className="overview-domain-card" onClick={() => setActive("assignments")}><h2>Khối lượng theo người phụ trách</h2>{employeeRanking.map(([label, value]) => <span key={label}><b>{label}</b><i><em style={{ width: `${Math.max(4, value / Math.max(employeeRanking[0]?.[1] || 1, 1) * 100)}%` }} /></i><strong>{value}</strong></span>)}</button>
        <button type="button" className="overview-domain-card" onClick={() => setActive("assignments")}><h2>Phân bố theo mức ưu tiên</h2>{assignmentPriority.map(([label, value]) => <span key={label}><b>{label}</b><i><em style={{ width: `${Math.max(4, value / Math.max(assignmentPriority[0]?.[1] || 1, 1) * 100)}%` }} /></i><strong>{value}</strong></span>)}</button>
        <button type="button" className="overview-domain-card" onClick={() => setActive("assignments")}><h2>Phân công theo tổ xử lý</h2>{assignmentTeams.map(([label, value]) => <span key={label}><b>{label}</b><i><em style={{ width: `${Math.max(4, value / Math.max(assignmentTeams[0]?.[1] || 1, 1) * 100)}%` }} /></i><strong>{value}</strong></span>)}</button>
        <button type="button" className="overview-domain-card" onClick={() => setActive("employees")}><h2>Hiệu quả nhân viên</h2><div className="overview-domain-number">{count("employees")} <small>nhân viên</small></div><p>Click để xem bảng hiệu quả và khối lượng được giao</p></button>
      </section>
      <section className="overview-inventory-kpis">{inventoryKpis.map(([label, value, color]) => <button type="button" key={label} onClick={() => setActive("medicines")}><small>{label}</small><strong style={{ color }}>{value.toLocaleString("vi-VN")}</strong></button>)}</section>
      <section className="overview-inventory-charts">
        {["Tổng giá trị CLC", "Số lượng tồn BV và NT", "Giá trị tồn kho BV và NT", "Biến động tồn kho", "Top 10 thuốc giảm tồn nhiều nhất"].map((title, index) => <button type="button" key={title} onClick={() => setActive("medicines")} className="overview-inventory-chart"><h2>{title}</h2>{index === 4 ? <p>Danh sách thuốc cần xử lý theo mức ưu tiên và biến động tồn kho</p> : <div className="overview-inventory-bars"><i style={{ width: `${Math.max(15, 90 - index * 12)}%` }} /><i style={{ width: `${Math.max(12, 62 - index * 7)}%` }} /></div>}<span>Click để xem bảng chi tiết</span></button>)}
      </section>
      <section className="overview-product-panels">
        <button type="button" className="overview-product-panel total" onClick={() => setActive("medicines")}><small>TỔNG MÃ THUỐC</small><strong>{count("medicines").toLocaleString("vi-VN")}</strong><span>Theo danh sách hiện tại</span></button>
        <button type="button" className="overview-product-panel groups" onClick={() => setActive("medicines")}><small>SỐ NHÓM CLC</small><div><span>Chậm luân chuyển <b>{data.assignments.filter((row) => /^P4/i.test(String(row[6] ?? ""))).length}</b></span><span>Cận hạn <b>{data.assignments.filter((row) => !/^P4/i.test(String(row[6] ?? ""))).length}</b></span></div></button>
        <button type="button" className="overview-product-panel prefixes" onClick={() => setActive("medicines")}><small>MÃ THUỐC THEO 7 KÝ TỰ ĐẦU</small>{codeGroups.map(([code, value]) => <span key={code}><b>{code}</b><i><em style={{ width: `${Math.max(5, value / Math.max(codeGroups[0]?.[1] || 1, 1) * 100)}%` }} /></i><strong>{value}</strong></span>)}</button>
        <button type="button" className="overview-product-panel missing" onClick={() => setActive("medicines")}><small>CHƯA CÓ HẠN DÙNG</small><strong>{missingExpiry.toLocaleString("vi-VN")}</strong><span>Cần bổ sung thông tin</span></button>
      </section>
      <section className="overview-data-card">
        <div className="overview-data-heading">
          <div>
            <h2>
              Dữ liệu: {charts.find((chart) => chart.key === active)?.title}
            </h2>
            <p>Click biểu đồ phía trên để đổi bảng dữ liệu</p>
          </div>
          <button type="button" onClick={() => setActive("medicines")}>
            Về thuốc cận hạn
          </button>
        </div>
        <div className="overview-table-scroll">
          <table>
            <thead>
              <tr>
                <th>STT</th>
                <th>Thông tin chính</th>
                <th>Phân loại</th>
                <th>Giá trị</th>
              </tr>
            </thead>
            <tbody>
              {data[active].slice(0, 15).map((row, index) => {
                const values = Array.isArray(row) ? row : Object.values(row);
                return (
                  <tr key={index}>
                    <td>{index + 1}</td>
                    <td>{String(values[0] ?? "—")}</td>
                    <td>{String(values[1] ?? "—")}</td>
                    <td>{String(values[2] ?? "—")}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
        <div className="overview-pagination">
          Hiển thị {Math.min(15, data[active].length)} / {data[active].length}{" "}
          dòng
        </div>
      </section>
    </div>
  );
}
