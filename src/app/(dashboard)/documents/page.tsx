"use client";

import { useEffect, useMemo, useRef, useState, type ChangeEvent, type FormEvent, type PointerEvent } from "react";
import * as XLSX from "xlsx-js-style";
import { ChartNoAxesCombined, Table2 } from "lucide-react";
import { applyInventoryToAssignmentRow, INVENTORY_SUMMARY_EVENT, publishAssignmentRows, readInventorySummary, type InventorySummaryState } from "@/lib/inventory-context";
import EmployeeEffectiveness from "@/app/(dashboard)/alerts/page";

type AssignmentData = { headers: string[]; rows: (string | number)[][] };
const pageSizes = [15, 30, 50, 100];
const isAutoAssignedTeamHeader = (header: string) => header.trim().toLowerCase() === "tổ được phân công (tự động)";

export default function AssignmentPage() {
  const [data, setData] = useState<AssignmentData>({ headers: [], rows: [] });
  const [suppliers, setSuppliers] = useState<{ id: string; name: string; active: boolean }[]>([]);
  const [supplierDropdownOpen, setSupplierDropdownOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [searchColumn, setSearchColumn] = useState("all");
  const [kpiFilter, setKpiFilter] = useState<"all" | "p2" | "p4" | "unassigned">("all");
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(15);
  const [selectedRows, setSelectedRows] = useState<Set<number>>(new Set());
  const [selectedAssignment, setSelectedAssignment] = useState<{ row: (string | number)[]; index: number } | null>(null);
  const [detailWidth, setDetailWidth] = useState(400);
  const [detailTab, setDetailTab] = useState<"info" | "edit">("info");
  const [draftRow, setDraftRow] = useState<(string | number)[]>([]);
  const [showSaveConfirm, setShowSaveConfirm] = useState(false);
  const [showDeleteConfirm, setShowDeleteConfirm] = useState(false);
  const [showAddForm, setShowAddForm] = useState(false);
  const [newAssignment, setNewAssignment] = useState<Record<string, string>>({});
  const [importPreview, setImportPreview] = useState<{ row: (string | number)[]; errors: string[] }[]>([]);
  const [showImportErrorsOnly, setShowImportErrorsOnly] = useState(false);
  const [importToast, setImportToast] = useState<{ success: number; errors: number } | null>(null);
  const [importProgress, setImportProgress] = useState<number | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [inventorySummary, setInventorySummary] = useState<InventorySummaryState | null>(null);
  const [activeTab, setActiveTab] = useState<"assignments" | "effectiveness">("assignments");
  const tableRef = useRef<HTMLDivElement>(null);
  const scrollToTable = () => window.setTimeout(() => tableRef.current?.scrollIntoView({ behavior: "smooth", block: "start" }), 0);

  useEffect(() => {
    fetch("/api/assignment", { cache: "no-store" }).then(async (response) => {
      const result = await response.json();
      if (!response.ok || result.error) throw new Error(result.error || "Không thể tải dữ liệu phân công");
      return result as AssignmentData;
    }).then((result) => setData(result)).catch((reason: Error) => setError(reason.message)).finally(() => setLoading(false));
  }, []);
  useEffect(() => {
    if (data.rows.length) publishAssignmentRows(data.rows);
  }, [data.rows]);
  useEffect(() => {
    fetch("/api/suppliers", { cache: "no-store" }).then(async (response) => {
      const result = await response.json();
      if (!response.ok || result.error) throw new Error(result.error || "Không thể tải danh sách nhà cung cấp");
      return result;
    }).then((result) => setSuppliers(result.suppliers || [])).catch(() => setSuppliers([]));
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
  useEffect(() => { const closeSupplierDropdown = (event: MouseEvent) => { const target = event.target as HTMLElement; if (!target.closest(".supplier-picker")) setSupplierDropdownOpen(false); }; document.addEventListener("click", closeSupplierDropdown); return () => document.removeEventListener("click", closeSupplierDropdown); }, []);

  const effectiveRows = useMemo(() => data.rows.map((row) => applyInventoryToAssignmentRow(row, inventorySummary)), [data.rows, inventorySummary]);

  const filteredRows = useMemo(() => {
    const term = query.trim().toLowerCase();
    return effectiveRows.filter((row) => {
      const matchesKpi = kpiFilter === "all" || (kpiFilter === "p2" && String(row[6] ?? "").trim().startsWith("P2")) || (kpiFilter === "p4" && String(row[6] ?? "").trim().startsWith("P4")) || (kpiFilter === "unassigned" && String(row[10] ?? "").trim() === "Chưa phân công");
      const matchesSearch = !term || (searchColumn === "all" ? row.some((value) => String(value).toLowerCase().includes(term)) : String(row[Number(searchColumn)] ?? "").toLowerCase().includes(term));
      return matchesKpi && matchesSearch;
    });
  }, [effectiveRows, query, searchColumn, kpiFilter]);
  const totalPages = Math.max(1, Math.ceil(filteredRows.length / pageSize));
  const currentPage = Math.min(page, totalPages);
  const visibleRows = filteredRows.slice((currentPage - 1) * pageSize, currentPage * pageSize);
  const visibleRowNumbers = visibleRows.map((_, index) => (currentPage - 1) * pageSize + index + 1);
  const allVisibleSelected = visibleRowNumbers.length > 0 && visibleRowNumbers.every((rowNumber) => selectedRows.has(rowNumber));
  const pageItems: (number | "ellipsis")[] = totalPages <= 5
    ? Array.from({ length: totalPages }, (_, index) => index + 1)
    : currentPage <= 3
      ? [1, 2, 3, "ellipsis", totalPages]
      : currentPage >= totalPages - 2
        ? [1, "ellipsis", totalPages - 2, totalPages - 1, totalPages]
        : [1, "ellipsis", currentPage, "ellipsis", totalPages];
  const toggleRow = (rowNumber: number) => setSelectedRows((previous) => {
    const next = new Set(previous);
    if (next.has(rowNumber)) next.delete(rowNumber); else next.add(rowNumber);
    return next;
  });
  const toggleAllVisible = () => setSelectedRows((previous) => {
    const next = new Set(previous);
    if (allVisibleSelected) visibleRowNumbers.forEach((rowNumber) => next.delete(rowNumber));
    else visibleRowNumbers.forEach((rowNumber) => next.add(rowNumber));
    return next;
  });
  const deleteSelectedRows = () => {
    if (!selectedRows.size) return;
    setShowDeleteConfirm(true);
  };
  const confirmDeleteSelectedRows = async () => {
    const rowsToDelete = new Set(Array.from(selectedRows).map((rowNumber) => filteredRows[rowNumber - 1]));
    await Promise.all(Array.from(rowsToDelete).map((row) => fetch("/api/assignment", { method: "DELETE", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ code: row[0], warehouse: row[3] }) })));
    setData((previous) => ({ ...previous, rows: previous.rows.filter((row) => !rowsToDelete.has(row)) }));
    setSelectedRows(new Set());
    setShowDeleteConfirm(false);
  };
  const openAssignment = (row: (string | number)[], index: number) => {
    setSelectedAssignment({ row, index });
    setDraftRow([...row]);
    setDetailTab("info");
  };
  const startDetailResize = (event: PointerEvent<HTMLDivElement>) => {
    event.preventDefault();
    event.currentTarget.setPointerCapture?.(event.pointerId);
    const startX = event.clientX;
    const startWidth = detailWidth;
    const move = (moveEvent: globalThis.PointerEvent) => setDetailWidth(Math.min(600, Math.max(380, startWidth + startX - moveEvent.clientX)));
    const stop = () => { document.removeEventListener("pointermove", move); document.removeEventListener("pointerup", stop); };
    document.addEventListener("pointermove", move);
    document.addEventListener("pointerup", stop, { once: true });
  };
  const exportAssignmentData = () => {
    const workbook = XLSX.utils.book_new();
    const worksheet = XLSX.utils.aoa_to_sheet([data.headers, ...filteredRows]);
    worksheet["!cols"] = data.headers.map((header, index) => ({ wch: index === 0 ? 24 : Math.min(42, Math.max(14, header.length + 4)) }));
    worksheet["!freeze"] = { xSplit: 0, ySplit: 1 };
    worksheet["!autofilter"] = { ref: `A1:${XLSX.utils.encode_col(data.headers.length - 1)}${filteredRows.length + 1}` };
    data.headers.forEach((_, index) => {
      const cell = worksheet[XLSX.utils.encode_cell({ r: 0, c: index })];
      if (cell) cell.s = { fill: { fgColor: { rgb: "0F7F78" } }, font: { bold: true, color: { rgb: "FFFFFF" } }, alignment: { horizontal: "center", vertical: "center", wrapText: true }, border: { bottom: { style: "thin", color: { rgb: "DCE5EC" } } } };
    });
    XLSX.utils.book_append_sheet(workbook, worksheet, "Phan cong to");
    XLSX.writeFile(workbook, `phan-cong-to-${query ? "theo-bo-loc" : "toan-bo"}.xlsx`);
  };
  const downloadAssignmentTemplate = () => {
    const workbook = XLSX.utils.book_new();
    const worksheet = XLSX.utils.aoa_to_sheet([data.headers]);
    worksheet["!cols"] = data.headers.map((header, index) => ({ wch: index === 0 ? 24 : Math.min(42, Math.max(14, header.length + 4)) }));
    worksheet["!freeze"] = { xSplit: 0, ySplit: 1 };
    data.headers.forEach((_, index) => {
      const cell = worksheet[XLSX.utils.encode_cell({ r: 0, c: index })];
      if (cell) cell.s = { fill: { fgColor: { rgb: "0F7F78" } }, font: { bold: true, color: { rgb: "FFFFFF" } }, alignment: { horizontal: "center", vertical: "center", wrapText: true } };
    });
    XLSX.utils.book_append_sheet(workbook, worksheet, "Mau phan cong");
    XLSX.writeFile(workbook, "mau-phan-cong-to.xlsx");
  };
  const importAssignments = (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (!file) return;
    setImportProgress(0);
    const reader = new FileReader();
    reader.onprogress = (progressEvent) => {
      if (progressEvent.lengthComputable) setImportProgress(Math.round((progressEvent.loaded / progressEvent.total) * 100));
    };
    reader.onload = () => {
      setImportProgress(100);
      window.setTimeout(() => setImportProgress(null), 2000);
      const workbook = XLSX.read(reader.result, { type: "array", cellDates: false });
      const sheet = workbook.Sheets[workbook.SheetNames[0]];
      const importedRows = XLSX.utils.sheet_to_json<(string | number)[]>(sheet, { header: 1, defval: "", raw: true }).slice(1).filter((row) => row.some(Boolean));
      const existingKeys = new Set(data.rows.map((row) => `${String(row[0] ?? "").trim().toLowerCase()}|${String(row[3] ?? "").trim().toLowerCase()}`));
      const importedKeys = new Set<string>();
      setImportPreview(importedRows.map((row) => {
        const normalized = data.headers.map((_, index) => row[index] ?? "");
        const key = `${String(normalized[0] ?? "").trim().toLowerCase()}|${String(normalized[3] ?? "").trim().toLowerCase()}`;
        const duplicate = existingKeys.has(key) || importedKeys.has(key);
        importedKeys.add(key);
        const errors = [!String(normalized[0] ?? "").trim() ? "Thiếu mã thuốc" : "", !["BV", "NT"].includes(String(normalized[3] ?? "").trim()) ? "Kho BV / NT phải là BV hoặc NT" : "", duplicate ? "Trùng mã thuốc và kho" : ""].filter(Boolean);
        return { row: normalized, errors };
      }));
      setShowImportErrorsOnly(false);
    };
    reader.readAsArrayBuffer(file);
  };
  const addAssignment = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (importPreview.length) {
      const validRows = importPreview.filter((item) => item.errors.length === 0).map((item) => item.row);
      const errorCount = importPreview.length - validRows.length;
      await Promise.all(validRows.map((row) => fetch("/api/assignment", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ row }) })));
      setData((previous) => ({ ...previous, rows: [...previous.rows, ...validRows] }));
      setImportPreview([]);
      setShowAddForm(false);
      setImportToast({ success: validRows.length, errors: errorCount });
      return;
    }
    if (!String(newAssignment[data.headers[0]] ?? "").trim()) {
      const codeInput = document.querySelector(".assignment-add-grid input") as HTMLInputElement | null;
      codeInput?.classList.add("assignment-required-error");
      if (codeInput?.parentElement && !codeInput.parentElement.querySelector(".assignment-required-message")) {
        const message = document.createElement("small");
        message.className = "assignment-required-message";
        message.textContent = "Mã thuốc là bắt buộc";
        codeInput.parentElement.appendChild(message);
      }
      codeInput?.focus();
      window.setTimeout(() => {
        codeInput?.classList.remove("assignment-required-error");
        codeInput?.parentElement?.querySelector(".assignment-required-message")?.remove();
      }, 2500);
      return;
    }
    const row = data.headers.map((header) => newAssignment[header] ?? "");
    await fetch("/api/assignment", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ row }) });
    setData((previous) => ({ ...previous, rows: [...previous.rows, row] }));
    setNewAssignment({});
    setShowAddForm(false);
    setPage(1);
    setImportToast({ success: 1, errors: 0 });
  };
  useEffect(() => setPage(1), [query, pageSize, searchColumn]);
  useEffect(() => {
    if (!importToast) return;
    const timer = window.setTimeout(() => setImportToast(null), 4000);
    return () => window.clearTimeout(timer);
  }, [importToast]);
  useEffect(() => {
    const confirmSave = (event: MouseEvent) => {
      const target = event.target as HTMLElement;
      if (target.closest(".assignment-edit-fields > button")) {
        event.preventDefault();
        event.stopPropagation();
        if (selectedAssignment) void fetch("/api/assignment", { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ row: draftRow, old_code: selectedAssignment.row[0], old_warehouse: selectedAssignment.row[3] }) });
        setShowSaveConfirm(true);
      }
    };
    document.addEventListener("click", confirmSave, true);
    return () => document.removeEventListener("click", confirmSave, true);
  }, [selectedAssignment, draftRow]);
  useEffect(() => {
    const closeOnOutsideClick = (event: MouseEvent) => {
      const target = event.target as HTMLElement;
      if (selectedAssignment && !target.closest(".assignment-table-wrap, .assignment-pagination, .assignment-detail-panel, .assignment-detail-resize-handle, .assignment-save-modal")) {
        setSelectedAssignment(null);
      }
    };
    document.addEventListener("click", closeOnOutsideClick);
    return () => document.removeEventListener("click", closeOnOutsideClick);
  }, [selectedAssignment]);
  const assignmentSummary = useMemo(() => {
    const countBy = (index: number) => Object.entries(effectiveRows.reduce<Record<string, number>>((result, row) => {
      const key = String(row[index] ?? "").trim() || "Chưa phân loại";
      result[key] = (result[key] || 0) + 1;
      return result;
    }, {})).sort((a, b) => b[1] - a[1]);
    const warehousePriority = ["BV", "NT"].map((warehouse) => ({ warehouse, values: ["P2 - Cao", "P3 - Theo dõi", "P4 - Chậm luân chuyển"].map((priority) => effectiveRows.filter((row) => String(row[3] ?? "").trim() === warehouse && String(row[6] ?? "").trim() === priority).length) }));
    return { total: effectiveRows.length, unassigned: effectiveRows.filter((row) => String(row[10] ?? "").trim() === "Chưa phân công").length, supply: countBy(8), priority: countBy(6), warehouse: countBy(3), teams: countBy(10), warehousePriority };
  }, [effectiveRows]);

  return <div className="relative assignment-page documents-assignment-page space-y-4">
    <div className="assignment-view-tabs" role="tablist" aria-label="Nội dung phân công tổ">
      <button type="button" role="tab" aria-selected={activeTab === "assignments"} className={activeTab === "assignments" ? "active" : ""} onClick={() => setActiveTab("assignments")}><Table2 size={16} aria-hidden="true" />Danh sách phân công</button>
      <button type="button" role="tab" aria-selected={activeTab === "effectiveness"} className={activeTab === "effectiveness" ? "active" : ""} onClick={() => setActiveTab("effectiveness")}><ChartNoAxesCombined size={17} aria-hidden="true" />Hiệu quả nhân viên</button>
    </div>
    {activeTab === "assignments" && !loading && !error && <><div className="assignment-kpi-grid"><button type="button" className={`assignment-kpi-card ${kpiFilter === "all" ? "active" : ""}`} onClick={() => { setKpiFilter("all"); setQuery(""); scrollToTable(); }}><span className="assignment-kpi-icon">Σ</span><div><small>Tổng dòng phân công</small><strong>{assignmentSummary.total}</strong><em>BV và NT</em></div></button><button type="button" className={`assignment-kpi-card ${kpiFilter === "p2" ? "active" : ""}`} onClick={() => { setKpiFilter("p2"); setQuery(""); scrollToTable(); }}><span className="assignment-kpi-icon">!</span><div><small>Mức ưu tiên cao</small><strong>{assignmentSummary.priority.find(([key]) => key.startsWith("P2"))?.[1] ?? 0}</strong><em>P2 - Cao</em></div></button><button type="button" className={`assignment-kpi-card ${kpiFilter === "p4" ? "active" : ""}`} onClick={() => { setKpiFilter("p4"); setQuery(""); scrollToTable(); }}><span className="assignment-kpi-icon">↻</span><div><small>Chậm luân chuyển</small><strong>{assignmentSummary.priority.find(([key]) => key.startsWith("P4"))?.[1] ?? 0}</strong><em>P4 cần theo dõi</em></div></button><button type="button" className={`assignment-kpi-card ${kpiFilter === "unassigned" ? "active" : ""}`} onClick={() => { setKpiFilter("unassigned"); setQuery(""); scrollToTable(); }}><span className="assignment-kpi-icon">✓</span><div><small>Chưa phân công</small><strong>{assignmentSummary.unassigned}</strong><em>Cần kiểm tra</em></div></button></div><div className="assignment-chart-grid"><section className="assignment-chart-card"><header><span>▥</span><div><h2>Khối lượng theo người phụ trách</h2><p>Số dòng được giao cho Cung ứng</p></div></header><div className="assignment-bars">{assignmentSummary.supply.map(([name, value]) => <div className="assignment-bar-row" key={name}><label>{name}</label><div><span style={{ width: `${Math.max(4, (value / Math.max(1, assignmentSummary.supply[0][1])) * 100)}%` }} /> </div><b>{value}</b></div>)}</div></section><section className="assignment-chart-card"><header><span>◫</span><div><h2>Phân bổ theo mức ưu tiên</h2><p>Quy mô phân công theo nhóm xử lý</p></div></header><div className="assignment-bars">{assignmentSummary.priority.map(([name, value]) => <div className="assignment-bar-row" key={name}><label>{name.replace(" - ", "\n")}</label><div><span className={name.startsWith("P4") ? "orange" : name.startsWith("P2") ? "red" : "green"} style={{ width: `${Math.max(4, (value / Math.max(1, assignmentSummary.total)) * 100)}%` }} /></div><b>{value}</b></div>)}</div></section><section className="assignment-chart-card"><header><span>▤</span><div><h2>Phân bổ tồn kho BV và NT</h2><p>Số dòng theo khu vực kho</p></div></header><div className="assignment-dual-bars">{assignmentSummary.warehouse.map(([name, value]) => <div key={name}><strong>{name}</strong><div><span className={name === "BV" ? "teal" : "yellow"} style={{ height: `${Math.max(8, (value / Math.max(1, assignmentSummary.total)) * 100)}%` }} /></div><b>{value}</b></div>)}</div></section><section className="assignment-chart-card"><header><span>◎</span><div><h2>Phân công theo tổ xử lý</h2><p>Phạm vi phối hợp thực tế</p></div></header><div className="assignment-bars">{assignmentSummary.teams.map(([name, value]) => <div className="assignment-bar-row" key={name}><label>{name}</label><div><span className="teal" style={{ width: `${Math.max(4, (value / Math.max(1, assignmentSummary.total)) * 100)}%` }} /></div><b>{value}</b></div>)}</div></section></div></>}
    {activeTab === "assignments" ? <section ref={tableRef} className="chart-card assignment-table-card rounded-xl border border-slate-200 bg-white shadow-sm" style={selectedAssignment ? { width: `calc(100% - ${detailWidth + 15}px)`, marginRight: 0 } : undefined}>
      <div className="assignment-search-toolbar"><select value={searchColumn} onChange={(event) => setSearchColumn(event.target.value)} aria-label="Chọn cột tìm kiếm"><option value="all">Tất cả các cột</option>{data.headers.map((header, index) => <option key={header} value={index}>{header}</option>)}</select><input value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Nhập nội dung cần tìm..." aria-label="Nội dung tìm kiếm" />{kpiFilter !== "all" && <><span className="assignment-filter-notice">Đang lọc: {kpiFilter === "p2" ? "Mức ưu tiên cao" : kpiFilter === "p4" ? "Chậm luân chuyển" : "Chưa phân công"}</span><button type="button" className="assignment-clear-kpi-filter" onClick={() => { setKpiFilter("all"); setQuery(""); scrollToTable(); }}>Bỏ lọc</button></>}{selectedRows.size > 0 && <div className="assignment-selection-status"><span>Đã chọn <b>{selectedRows.size}</b> dòng</span><button type="button" className="assignment-delete-selected" onClick={deleteSelectedRows}>Xóa dòng</button><button type="button" onClick={() => setSelectedRows(new Set())}>Bỏ chọn</button></div>}<button type="button" onClick={() => setShowAddForm(true)} className="assignment-toolbar-button primary">+ Thêm dữ liệu</button><button type="button" onClick={exportAssignmentData} className="assignment-toolbar-button">↓ Export data</button></div>
      {loading && <p className="p-6 text-sm text-slate-500">Đang tải dữ liệu...</p>}
      {error && <p className="p-6 text-sm text-red-600">{error}</p>}
      {!loading && !error && <><div className="assignment-table-wrap"><table className="dashboard-detail-table assignment-table w-full min-w-[1900px] text-left text-sm"><thead><tr><th className="assignment-serial-header"><input type="checkbox" aria-label="Chọn tất cả dòng đang hiển thị" checked={allVisibleSelected} onChange={toggleAllVisible} /></th>{data.headers.map((header) => <th key={header} className="whitespace-normal bg-slate-100 px-3 py-3 font-bold text-slate-700">{header}</th>)}</tr></thead><tbody>{visibleRows.map((row, rowIndex) => { const rowNumber = (currentPage - 1) * pageSize + rowIndex + 1; return <tr key={`${row[0]}-${rowIndex}`} onClick={() => openAssignment(row, rowNumber)} className={`border-t border-slate-200 odd:bg-white even:bg-slate-50/60 hover:bg-teal-50/40 ${selectedAssignment?.index === rowNumber ? "assignment-selected-row" : ""}`}><td className="assignment-serial-cell" onClick={(event) => event.stopPropagation()}><span className="assignment-serial-number">{rowNumber}</span><input type="checkbox" aria-label={`Chọn dòng ${rowNumber}`} checked={selectedRows.has(rowNumber)} onChange={() => toggleRow(rowNumber)} /></td>{row.map((value, index) => <td key={`${index}-${rowIndex}`} title={String(value)} className={`max-w-[280px] whitespace-normal px-3 py-3 align-top ${index === 0 ? "font-bold text-blue-700" : "text-slate-700"}`}>{typeof value === "number" ? new Intl.NumberFormat("vi-VN").format(value) : value}</td>)}</tr>; })}</tbody></table></div><div className="assignment-pagination flex flex-wrap items-center gap-3 border-t border-slate-200 px-4 py-3 text-sm text-slate-600"><span>Hiển thị {filteredRows.length ? (currentPage - 1) * pageSize + 1 : 0}–{Math.min(currentPage * pageSize, filteredRows.length)} trong {filteredRows.length} dòng</span><span>Số dòng</span><select value={pageSize} onChange={(event) => setPageSize(Number(event.target.value))} className="rounded-md border border-slate-300 bg-white px-2 py-1">{pageSizes.map((size) => <option key={size}>{size}</option>)}</select><div className="assignment-page-numbers flex items-center gap-1"><button disabled={currentPage === 1} onClick={() => setPage(1)} aria-label="Trang đầu" className="rounded-md border px-2 py-1 disabled:opacity-40">«</button><button disabled={currentPage === 1} onClick={() => setPage(currentPage - 1)} aria-label="Trang trước" className="rounded-md border px-2 py-1 disabled:opacity-40">‹</button>{pageItems.map((item, index) => item === "ellipsis" ? <span key={`ellipsis-${index}`} className="px-1">…</span> : <button key={item} onClick={() => setPage(item)} className={`rounded-md border px-2.5 py-1 ${currentPage === item ? "current" : ""}`}>{item}</button>)}<button disabled={currentPage === totalPages} onClick={() => setPage(currentPage + 1)} aria-label="Trang sau" className="rounded-md border px-2 py-1 disabled:opacity-40">›</button><button disabled={currentPage === totalPages} onClick={() => setPage(totalPages)} aria-label="Trang cuối" className="rounded-md border px-2 py-1 disabled:opacity-40">»</button></div></div></>}
      {selectedAssignment && <aside className="assignment-detail-panel" style={{ width: `${detailWidth}px` }}><div className="assignment-detail-resize-handle" onPointerDown={startDetailResize} role="separator" aria-label="Kéo để thay đổi độ rộng panel" /><div className="assignment-detail-heading"><div><span>Chi tiết phân công</span><h3>{selectedAssignment.row[0] || "—"}</h3></div><button type="button" onClick={() => setSelectedAssignment(null)} aria-label="Đóng">×</button></div><div className="assignment-detail-tabs"><button type="button" className={detailTab === "info" ? "active" : ""} onClick={() => setDetailTab("info")}>Thông tin</button><button type="button" className={detailTab === "edit" ? "active" : ""} onClick={() => setDetailTab("edit")}>Edit</button></div>{detailTab === "info" ? <div className="assignment-detail-fields">{data.headers.slice(0, 1).map((header, index) => <div key={header} className={data.headers.indexOf(header) === 0 ? "assignment-detail-code-field" : data.headers.indexOf(header) === 1 ? "assignment-detail-name-field" : ""}><span>{header}</span><b style={{ display: "block", whiteSpace: "normal", overflowWrap: "anywhere", wordBreak: "break-word", lineHeight: data.headers.indexOf(header) === 1 ? 1.55 : 1.4 }}>{String(selectedAssignment.row[data.headers.indexOf(header)] ?? "—") || "—"}</b></div>)}<div className="assignment-detail-name-ingredient-row">{data.headers.slice(1, 3).map((header, index) => <div key={header} className={data.headers.indexOf(header) === 0 ? "assignment-detail-code-field" : data.headers.indexOf(header) === 1 ? "assignment-detail-name-field" : ""}><span>{header}</span><b style={{ display: "block", whiteSpace: "normal", overflowWrap: "anywhere", wordBreak: "break-word", lineHeight: data.headers.indexOf(header) === 1 ? 1.55 : 1.4 }}>{String(selectedAssignment.row[data.headers.indexOf(header)] ?? "—") || "—"}</b></div> )}</div>{data.headers.slice(3).map((header, index) => <div key={header} className={data.headers.indexOf(header) === 0 ? "assignment-detail-code-field" : data.headers.indexOf(header) === 1 ? "assignment-detail-name-field" : ""}><span>{header}</span><b style={{ display: "block", whiteSpace: "normal", overflowWrap: "anywhere", wordBreak: "break-word", lineHeight: data.headers.indexOf(header) === 1 ? 1.55 : 1.4 }}>{String(selectedAssignment.row[data.headers.indexOf(header)] ?? "—") || "—"}</b></div>)}</div> : <div className="assignment-edit-fields">{data.headers.map((header, index) => <label key={header}>{header}{header.toLowerCase().includes("ncc") ? <div className="supplier-picker"><input value={String(draftRow[index] ?? "")} onFocus={() => setSupplierDropdownOpen(true)} onChange={(event) => { setSupplierDropdownOpen(true); setDraftRow((previous) => previous.map((value, itemIndex) => itemIndex === index ? event.target.value : value)); }} placeholder="Nhập mã hoặc tên nhà cung cấp..." /><span className="supplier-picker-arrow">▾</span>{supplierDropdownOpen && <div className="supplier-picker-menu">{suppliers.filter((supplier) => supplier.active && `${supplier.id} ${supplier.name}`.toLowerCase().includes(String(draftRow[index] ?? "").toLowerCase())).slice(0, 30).map((supplier) => <button type="button" key={supplier.id} onMouseDown={(event) => event.preventDefault()} onClick={() => { setDraftRow((previous) => previous.map((value, itemIndex) => itemIndex === index ? supplier.name : value)); setSupplierDropdownOpen(false); }}><b>{supplier.name}</b><small>{supplier.id}</small></button>)}{suppliers.filter((supplier) => supplier.active && `${supplier.id} ${supplier.name}`.toLowerCase().includes(String(draftRow[index] ?? "").toLowerCase())).length === 0 && <em>Không tìm thấy nhà cung cấp</em>}</div>}</div> : <input value={String(draftRow[index] ?? "")} onChange={(event) => setDraftRow((previous) => previous.map((value, itemIndex) => itemIndex === index ? event.target.value : value))} />}</label>)}<button type="button" onClick={() => { if (selectedAssignment) { setData((previous) => ({ ...previous, rows: previous.rows.map((row, index) => index === selectedAssignment.index - 1 ? draftRow : row) })); setSelectedAssignment({ ...selectedAssignment, row: draftRow }); setDetailTab("info"); } }}>Lưu thay đổi</button></div>}</aside>}
    </section> : <EmployeeEffectiveness />}
  {showSaveConfirm && <div className="assignment-save-modal" role="dialog" aria-modal="true"><div className="assignment-save-dialog"><div className="assignment-save-icon">!</div><h3>Xác nhận lưu thay đổi</h3><p>Bạn có muốn lưu các thay đổi vừa nhập không?</p><div><button type="button" onClick={() => setShowSaveConfirm(false)}>Hủy</button><button type="button" onClick={() => { if (selectedAssignment) { setData((previous) => ({ ...previous, rows: previous.rows.map((row, index) => index === selectedAssignment.index - 1 ? draftRow : row) })); setSelectedAssignment({ ...selectedAssignment, row: draftRow }); setDetailTab("info"); setShowSaveConfirm(false); } }}>Lưu thay đổi</button></div></div></div>}
  {showDeleteConfirm && <div className="assignment-save-modal" role="dialog" aria-modal="true"><div className="assignment-save-dialog"><div className="assignment-save-icon delete">!</div><h3>Xác nhận xóa dữ liệu</h3><p>Bạn có muốn xóa {selectedRows.size} dòng đã chọn không?</p><div><button type="button" onClick={() => setShowDeleteConfirm(false)}>Hủy</button><button type="button" className="assignment-confirm-delete" onClick={confirmDeleteSelectedRows}>Xóa dòng</button></div></div></div>}
  {showAddForm && <div className="assignment-add-modal" role="dialog" aria-modal="true"><form className="assignment-add-dialog" onSubmit={addAssignment}><header><h3>Thêm dữ liệu phân công</h3><button type="button" onClick={() => setShowAddForm(false)} aria-label="Đóng">×</button></header><div className="assignment-add-tools"><button type="button" className="assignment-toolbar-button template-button" onClick={downloadAssignmentTemplate}>↓ Tải file mẫu</button><label className="assignment-file-button import-button">↑ Import Excel<input type="file" accept=".xlsx,.xls" onChange={importAssignments} /></label></div>{importProgress !== null && <div className={`assignment-import-progress ${importProgress === 100 ? "success" : ""}`}><div><span>{importProgress === 100 ? "Import thành công" : "Đang import dữ liệu..."}</span><b>{importProgress}%</b></div><div className="assignment-import-progress-track"><span style={{ width: `${importProgress}%` }} /></div></div>}{importPreview.length > 0 && <div className="assignment-import-preview"><div className="assignment-import-summary"><span className="valid">Hợp lệ: {importPreview.filter((item) => item.errors.length === 0).length}</span><button type="button" className={`import-error-filter ${showImportErrorsOnly ? "active" : ""}`} onClick={() => setShowImportErrorsOnly((value) => !value)}>Lỗi: {importPreview.filter((item) => item.errors.length > 0).length}</button><span>Tổng: {importPreview.length} dòng</span></div><div className="assignment-import-all-rows"><table><thead><tr><th>Dòng</th><th>Trạng thái</th>{importPreview.some((item) => item.errors.length > 0) && <th>Chi tiết lỗi</th>}{data.headers.map((header) => <th key={header}>{header}</th>)}</tr></thead><tbody>{importPreview.map((item, itemIndex) => ({ item, itemIndex })).filter(({ item }) => !showImportErrorsOnly || item.errors.length > 0).map(({ item, itemIndex }) => <tr key={itemIndex} className={item.errors.length ? "has-error" : "is-valid"}><td>{itemIndex + 1}</td><td>{item.errors.length ? "Lỗi" : "Hợp lệ"}</td>{importPreview.some((entry) => entry.errors.length > 0) && <td className="import-error-detail">{item.errors.length ? item.errors.join("; ") : ""}</td>}{data.headers.map((header, columnIndex) => <td key={header}>{item.errors.length ? <input value={String(item.row[columnIndex] ?? "")} onChange={(event) => setImportPreview((previous) => previous.map((entry, index) => { if (index !== itemIndex) return entry; const row = [...entry.row]; row[columnIndex] = event.target.value; const errors = [!String(row[0] ?? "").trim() ? "Thiếu mã thuốc" : "", !["BV", "NT"].includes(String(row[3] ?? "").trim()) ? "Kho BV / NT phải là BV hoặc NT" : ""].filter(Boolean); return { row, errors }; }))} /> : <span>{String(item.row[columnIndex] ?? "")}</span>}</td>)}</tr>)}</tbody></table></div></div>}<div className="assignment-add-grid">{data.headers.map((header) => <label key={header}><span>{header}</span>{header.toLowerCase().includes("ncc") ? <div className="supplier-picker"><input value={newAssignment[header] ?? ""} onFocus={() => setSupplierDropdownOpen(true)} onChange={(event) => { setSupplierDropdownOpen(true); setNewAssignment((previous) => ({ ...previous, [header]: event.target.value })); }} placeholder="Nhập mã hoặc tên nhà cung cấp..." /><span className="supplier-picker-arrow">▾</span>{supplierDropdownOpen && <div className="supplier-picker-menu">{suppliers.filter((supplier) => supplier.active && `${supplier.id} ${supplier.name}`.toLowerCase().includes(String(newAssignment[header] ?? "").toLowerCase())).slice(0, 30).map((supplier) => <button type="button" key={supplier.id} onMouseDown={(event) => event.preventDefault()} onClick={() => { setNewAssignment((previous) => ({ ...previous, [header]: supplier.name })); setSupplierDropdownOpen(false); }}><b>{supplier.name}</b><small>{supplier.id}</small></button>)}{suppliers.filter((supplier) => supplier.active && `${supplier.id} ${supplier.name}`.toLowerCase().includes(String(newAssignment[header] ?? "").toLowerCase())).length === 0 && <em>Không tìm thấy nhà cung cấp</em>}</div>}</div> : <input value={newAssignment[header] ?? ""} onChange={(event) => setNewAssignment((previous) => ({ ...previous, [header]: event.target.value }))} />}</label>)}</div><div className="assignment-add-actions"><button type="button" className="assignment-toolbar-button" onClick={() => setShowAddForm(false)}>Hủy</button><button type="submit" className="assignment-toolbar-button primary">{importPreview.length ? "Xác nhận thêm dữ liệu" : "Thêm dữ liệu"}</button></div></form></div>}
    {importToast && <div className="assignment-import-toast" role="status"><strong>Thêm dữ liệu hoàn tất</strong><span className="success">Thành công: {importToast.success} dòng</span><span className="error">Lỗi: {importToast.errors} dòng</span></div>}
  </div>;
}

