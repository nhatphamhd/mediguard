"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { usePathname } from "next/navigation";
import { Award, BarChart3, CalendarDays, CircleAlert, Database, Download, ListFilter, RotateCcw, Search, TrendingDown, TrendingUp } from "lucide-react";
import * as XLSX from "xlsx-js-style";
import { publishInventorySummary } from "@/lib/inventory-context";

type Medicine = { id: number; code: string; name: string; price?: string; expiry: string; group: string; condition?: string; custom: Record<string, string>; bv_stock_opening?: number | string; nt_stock_opening?: number | string; bv_stock_closing?: number | string; nt_stock_closing?: number | string; stock_opening_date?: string; stock_closing_date?: string };
type PeriodSnapshot = { period?: { key: string }; rows: Medicine[]; extraColumns: string[] };
type Movement = { label: string; value: number; color: string };
type ChangeDetail = { code: string; name: string; price: number; expiry: string; group: string; condition: string; startBV: number; endBV: number; startNT: number; endNT: number; start: number; end: number; diff: number; valueDiff: number; startValue: number; endValue: number; status: string };
type KpiTimelinePoint = { label: string; tracked: number; decrease: number; steady: number; increase: number };

const money = (value: number) => new Intl.NumberFormat("vi-VN").format(value) + " VND";

function normalizeDateInput(value: string) {
  const digits = value.replace(/\D/g, "").slice(0, 8);
  if (digits.length !== 8) return value;
  const first = Number(digits.slice(0, 2));
  const second = Number(digits.slice(2, 4));
  const month = second > 12 && first <= 12 ? first : second;
  const day = second > 12 && first <= 12 ? second : first;
  const candidate = `${digits.slice(4, 8)}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
  return isValidIsoDate(candidate) ? candidate : value;
}

function isValidIsoDate(value: string) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const [year, month, day] = value.split("-").map(Number);
  const actual = new Date(year, month - 1, day);
  return actual.getFullYear() === year && actual.getMonth() === month - 1 && actual.getDate() === day;
}

function normalizeStoredDate(value: unknown) {
  const raw = String(value ?? "").trim();
  const isoMatch = raw.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (isoMatch) {
    const [, year, first, second] = isoMatch;
    const firstNumber = Number(first);
    const secondNumber = Number(second);
    const repaired = firstNumber > 12 && secondNumber <= 12
      ? `${year}-${second}-${first}`
      : raw;
    return isValidIsoDate(repaired) ? repaired : "";
  }
  const normalized = normalizeDateInput(raw);
  return isValidIsoDate(normalized) ? normalized : "";
}

function displayDateInput(value: string) {
  const normalized = normalizeStoredDate(value);
  return normalized ? `${normalized.slice(8, 10)}-${normalized.slice(5, 7)}-${normalized.slice(0, 4)}` : "";
}

function periodKey(date: string) { return date ? date.slice(0, 7) : ""; }

function shiftMonth(value: string, amount: number) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return value;
  const [year, month, day] = value.split("-").map(Number);
  const next = new Date(year, month - 1 + amount, 1);
  const lastDay = new Date(next.getFullYear(), next.getMonth() + 1, 0).getDate();
  return `${next.getFullYear()}-${String(next.getMonth() + 1).padStart(2, "0")}-${String(Math.min(day, lastDay)).padStart(2, "0")}`;
}

function columnDate(column: string, fallbackYear: string) {
  const match = column.match(/(\d{1,2})\/(\d{1,2})(?:\/(\d{4}))?/);
  if (!match) return null;
  return `${match[3] || fallbackYear}-${match[2].padStart(2, "0")}-${match[1].padStart(2, "0")}`;
}

function snapshotFor(key: string, apiRows: Medicine[]): PeriodSnapshot {
  try {
    const saved = JSON.parse(localStorage.getItem("mediguard_inventory_snapshots") || "{}")[key] as PeriodSnapshot | undefined;
    if (saved?.rows) return saved;
  } catch { /* Use API data when browser storage is unavailable. */ }
  return { rows: apiRows, extraColumns: Array.from(new Set(apiRows.flatMap(row => Object.keys(row.custom || {})))) };
}

function snapshotDates(snapshot: PeriodSnapshot, key: string) {
  const year = key.slice(0, 4);
  return Array.from(new Set(snapshot.extraColumns.map(column => columnDate(column, year)).filter(Boolean) as string[])).sort();
}

function stockDate(row: Medicine, phase: "opening" | "closing") {
  return normalizeStoredDate(phase === "opening" ? row.stock_opening_date : row.stock_closing_date);
}

function periodStock(row: Medicine, date: string, phase?: "opening" | "closing") {
  const values = Object.entries(row.custom || {}).filter(([column]) => columnDate(column, date.slice(0, 4)) === date);
  if (values.length) return values.reduce((sum, [, value]) => sum + numericValue(value), 0);
  if (phase && stockDate(row, phase) === date) {
    if (phase === "opening") return numericValue(row.bv_stock_opening) + numericValue(row.nt_stock_opening);
    return numericValue(row.bv_stock_closing) + numericValue(row.nt_stock_closing);
  }
  return 0;
}

function periodStockByLocation(row: Medicine, date: string, location: "BV" | "NT", phase?: "opening" | "closing") {
  const values = Object.entries(row.custom || {}).filter(([column]) => columnDate(column, date.slice(0, 4)) === date && column.toUpperCase().includes(location));
  if (values.length) return values.reduce((sum, [, value]) => sum + numericValue(value), 0);
  if (phase && stockDate(row, phase) === date) {
    if (phase === "opening") return numericValue(location === "BV" ? row.bv_stock_opening : row.nt_stock_opening);
    return numericValue(location === "BV" ? row.bv_stock_closing : row.nt_stock_closing);
  }
  return 0;
}

function numericValue(value: string | number | undefined) {
  return Number(String(value ?? "").replace(/[^0-9.-]/g, "")) || 0;
}

function periodTotal(snapshot: PeriodSnapshot, date: string, phase?: "opening" | "closing") {
  return snapshot.rows.reduce((sum, row) => sum + numericValue(row.price) * periodStock(row, date, phase), 0);
}

export default function Dashboard() {
  const pathname = usePathname();
  // Tổng quan now uses the complete inventory-lookup view as its source of
  // truth. The old overview cards/charts are intentionally removed.
  const embedded = pathname === "/products" || pathname === "/dashboard";
  const [fromDate, setFromDate] = useState("");
  const [pendingFromDate, setPendingFromDate] = useState("");
  const [toDate, setToDate] = useState("");
  const [pendingToDate, setPendingToDate] = useState("");
  const [dateError, setDateError] = useState("");
  const [dateErrorField, setDateErrorField] = useState<"from" | "to" | "">("");
  const [rows, setRows] = useState<Medicine[]>([]);
  const [selectedMovement, setSelectedMovement] = useState<string | null>(null);
  const [tablePage, setTablePage] = useState(1);
  const [activeTab, setActiveTab] = useState<"overview" | "lookup">(embedded ? "lookup" : "overview");
  const [tablePageSize, setTablePageSize] = useState(15);
  const detailTableRef = useRef<HTMLDivElement>(null);

  function scrollToDetailTable() {
    window.setTimeout(() => detailTableRef.current?.scrollIntoView({ behavior: "smooth", block: "start" }), 0);
  }

  useEffect(() => {
    if (!embedded && new URLSearchParams(window.location.search).get("tab") === "lookup") {
      setActiveTab("lookup");
    }
    fetch("/api/medicines").then(response => response.json()).then(data => setRows(Array.isArray(data) ? data : [])).catch(() => setRows([]));
    try {
      const saved = JSON.parse(localStorage.getItem("mediguard_dashboard_dates") || "null");
      const savedFrom = normalizeStoredDate(saved?.fromDate);
      const savedTo = normalizeStoredDate(saved?.toDate);
      if (savedFrom) { setFromDate(savedFrom); setPendingFromDate(savedFrom); }
      if (savedTo) { setToDate(savedTo); setPendingToDate(savedTo); }
      if (savedFrom && savedTo) persistDates(savedFrom, savedTo);
    } catch { /* Keep empty filters when storage is unavailable. */ }
  }, [embedded]);

  function updateDateRange(nextFrom: string, nextTo: string, changed: "from" | "to") {
    const normalizedFrom = normalizeStoredDate(nextFrom);
    const normalizedTo = normalizeStoredDate(nextTo);
    const valid = /^\d{4}-\d{2}-\d{2}$/.test(normalizedFrom) && /^\d{4}-\d{2}-\d{2}$/.test(normalizedTo);
    const invalid = valid && normalizedTo <= normalizedFrom;
    setDateError(invalid ? (changed === "from" ? "Từ ngày phải nhỏ hơn Đến ngày." : "Đến ngày phải lớn hơn Từ ngày.") : "");
    setDateErrorField(invalid ? changed : "");
    if (valid && !invalid) {
      setFromDate(normalizedFrom);
      setToDate(normalizedTo);
      persistDates(normalizedFrom, normalizedTo);
    }
  }

  function persistDates(nextFrom: string, nextTo: string) {
    localStorage.setItem("mediguard_dashboard_dates", JSON.stringify({ fromDate: nextFrom, toDate: nextTo }));
  }

  function resetDateRange() {
    setFromDate("");
    setPendingFromDate("");
    setToDate("");
    setPendingToDate("");
    setDateError("");
    setDateErrorField("");
    setSelectedMovement(null);
    setTablePage(1);
    localStorage.removeItem("mediguard_dashboard_dates");
    publishInventorySummary(null);
  }

  const summary = useMemo(() => {
    if (!fromDate || !toDate || dateError || !rows.length) return { count: 0, movements: [{ label: "Số mã giảm tồn", value: 0, color: "#4d83bd" }, { label: "Số mã đứng yên", value: 0, color: "#c65353" }, { label: "Số mã tăng tồn", value: 0, color: "#96b746" }], startTotal: 0, endTotal: 0, startBVTotal: 0, endBVTotal: 0, startNTTotal: 0, endNTTotal: 0, startBVValue: 0, endBVValue: 0, startNTValue: 0, endNTValue: 0, details: [] as ChangeDetail[] };
    const fromKey = periodKey(fromDate);
    const toKey = periodKey(toDate);
    const startSnapshot = snapshotFor(fromKey, rows);
    const endSnapshot = snapshotFor(toKey, rows);
    const startDates = snapshotDates(startSnapshot, fromKey);
    const endDates = snapshotDates(endSnapshot, toKey);
    const apiOpeningDates = Array.from(new Set(rows.map(row => stockDate(row, "opening")).filter((date): date is string => Boolean(date) && date >= fromDate && date <= toDate))).sort();
    const apiClosingDates = Array.from(new Set(rows.map(row => stockDate(row, "closing")).filter((date): date is string => Boolean(date) && date >= fromDate && date <= toDate))).sort();
    const hasApiStock = apiOpeningDates.length > 0 && apiClosingDates.length > 0;
    if (!startDates.length && !endDates.length && !hasApiStock) return { count: 0, movements: [{ label: "Số mã giảm tồn", value: 0, color: "#4d83bd" }, { label: "Số mã đứng yên", value: 0, color: "#c65353" }, { label: "Số mã tăng tồn", value: 0, color: "#96b746" }], startTotal: 0, endTotal: 0, startBVTotal: 0, endBVTotal: 0, startNTTotal: 0, endNTTotal: 0, startBVValue: 0, endBVValue: 0, startNTValue: 0, endNTValue: 0, details: [] as ChangeDetail[] };
    const startDate = startDates[0] || apiOpeningDates[0] || fromDate;
    const endDate = endDates[endDates.length - 1] || apiClosingDates[apiClosingDates.length - 1] || toDate;
    const startRows = startSnapshot.rows;
    const endRows = endSnapshot.rows;
    const allCodes = new Set([...startRows.map(row => row.code), ...endRows.map(row => row.code)].filter(Boolean));
    const startByCode = new Map(startRows.map(row => [row.code, row]));
    const endByCode = new Map(endRows.map(row => [row.code, row]));
    let decrease = 0; let same = 0; let increase = 0;
    const details: ChangeDetail[] = [];
    allCodes.forEach(code => { const startRow = startByCode.get(code) || { custom: {} } as Medicine; const endRow = endByCode.get(code) || { custom: {} } as Medicine; const startBV = periodStockByLocation(startRow, startDate, "BV", "opening"); const endBV = periodStockByLocation(endRow, endDate, "BV", "closing"); const startNT = periodStockByLocation(startRow, startDate, "NT", "opening"); const endNT = periodStockByLocation(endRow, endDate, "NT", "closing"); const start = startBV + startNT; const end = endBV + endNT; const price = numericValue(startRow.price || endRow.price); const status = end < start ? "Số mã giảm tồn" : end > start ? "Số mã tăng tồn" : "Số mã đứng yên"; if (status === "Số mã giảm tồn") decrease += 1; else if (status === "Số mã tăng tồn") increase += 1; else same += 1; details.push({ code, name: startRow.name || endRow.name || "", price, expiry: startRow.expiry || endRow.expiry || "", group: startRow.group || endRow.group || "", condition: startRow.condition || endRow.condition || "", startBV, endBV, startNT, endNT, start, end, diff: end - start, valueDiff: (end - start) * price, startValue: start * price, endValue: end * price, status }); });
    return { count: allCodes.size, movements: [{ label: "Số mã giảm tồn", value: decrease, color: "#4d83bd" }, { label: "Số mã đứng yên", value: same, color: "#c65353" }, { label: "Số mã tăng tồn", value: increase, color: "#96b746" }], startTotal: periodTotal(startSnapshot, startDate, "opening"), endTotal: periodTotal(endSnapshot, endDate, "closing"), startBVTotal: details.reduce((sum, item) => sum + item.startBV, 0), endBVTotal: details.reduce((sum, item) => sum + item.endBV, 0), startNTTotal: details.reduce((sum, item) => sum + item.startNT, 0), endNTTotal: details.reduce((sum, item) => sum + item.endNT, 0), startBVValue: details.reduce((sum, item) => sum + item.startBV * item.price, 0), endBVValue: details.reduce((sum, item) => sum + item.endBV * item.price, 0), startNTValue: details.reduce((sum, item) => sum + item.startNT * item.price, 0), endNTValue: details.reduce((sum, item) => sum + item.endNT * item.price, 0), details };
  }, [fromDate, toDate, dateError, rows]);
  useEffect(() => {
    if (!fromDate || !toDate || dateError) {
      publishInventorySummary(null);
      return;
    }
    publishInventorySummary({
      fromDate,
      toDate,
      hasData: summary.details.length > 0,
      details: summary.details,
    });
  }, [fromDate, toDate, dateError, summary.details]);
  const tableDetails = summary.details.filter(item => !selectedMovement || selectedMovement === "Tất cả mã" || item.status === selectedMovement);
  const kpiTimeline = useMemo<KpiTimelinePoint[]>(() => {
    if (!fromDate || !toDate || !rows.length) return [];
    const fromKey = periodKey(fromDate);
    const toKey = periodKey(toDate);
    const fromSnapshot = snapshotFor(fromKey, rows);
    const toSnapshot = snapshotFor(toKey, rows);
    const actualDates = Array.from(new Set([
      ...snapshotDates(fromSnapshot, fromKey),
      ...snapshotDates(toSnapshot, toKey),
    ])).filter((date) => date >= fromDate && date <= toDate).sort();
    const dates = actualDates.length ? actualDates : [fromDate, toDate];
    const baselineDate = snapshotDates(fromSnapshot, fromKey)[0] || fromDate;
    const baseline = new Map(fromSnapshot.rows.map((row) => [row.code, periodStock(row, baselineDate, "opening")]));
    return dates.map((date, index) => {
      const snapshot = periodKey(date) === fromKey ? fromSnapshot : toSnapshot;
      const phase = index === 0 ? "opening" : date === toDate ? "closing" : undefined;
      const current = new Map(snapshot.rows.map((row) => [row.code, periodStock(row, date, phase)]));
      let tracked = 0; let decrease = 0; let steady = 0; let increase = 0;
      const codes = new Set([...baseline.keys(), ...current.keys()]);
      codes.forEach((code) => {
        const value = current.get(code) || 0;
        const oldValue = baseline.get(code) || 0;
        if (value > 0) tracked += 1;
        if (index === 0) return;
        if (value < oldValue) decrease += 1;
        else if (value > oldValue) increase += 1;
        else steady += 1;
      });
      const dateLabel = date.slice(8, 10) + "/" + date.slice(5, 7);
      const label = index === 0 ? `Đầu kỳ (${dateLabel})` : index === dates.length - 1 ? `Cuối kỳ (${dateLabel})` : dateLabel;
      return { label, tracked, decrease, steady, increase };
    });
  }, [fromDate, toDate, rows]);
  const tableTotalPages = Math.max(1, Math.ceil(tableDetails.length / tablePageSize));
  const visibleTableDetails = tableDetails.slice((Math.min(tablePage, tableTotalPages) - 1) * tablePageSize, Math.min(tablePage, tableTotalPages) * tablePageSize);

  function applyDateRange() {
    const nextFrom = normalizeStoredDate(pendingFromDate);
    const nextTo = normalizeStoredDate(pendingToDate);
    setPendingFromDate(nextFrom);
    setPendingToDate(nextTo);
    updateDateRange(nextFrom, nextTo, "to");
    if (/^\d{4}-\d{2}-\d{2}$/.test(nextFrom) && /^\d{4}-\d{2}-\d{2}$/.test(nextTo) && nextTo > nextFrom) {
      setFromDate(nextFrom);
      setToDate(nextTo);
      persistDates(nextFrom, nextTo);
    }
  }

  // The old overview dashboard is no longer rendered. Both the dashboard
  // route and the inventory-lookup tab use the same data-driven view below.

  const tableTotals = tableDetails.reduce((total, item) => ({ startBV: total.startBV + item.startBV, endBV: total.endBV + item.endBV, startNT: total.startNT + item.startNT, endNT: total.endNT + item.endNT, start: total.start + item.start, end: total.end + item.end, diff: total.diff + Math.max(item.diff, 0), valueDiff: total.valueDiff + Math.abs(item.valueDiff), startValue: total.startValue + item.startValue, endValue: total.endValue + item.endValue }), { startBV: 0, endBV: 0, startNT: 0, endNT: 0, start: 0, end: 0, diff: 0, valueDiff: 0, startValue: 0, endValue: 0 });
const exportInventoryData = () => { const headers = ["STT", "Mã thuốc", "Tên thuốc", "Đơn giá (VNĐ)", "Hạn dùng", "Nhóm", "Thực trạng", "BV đầu kỳ", "BV cuối kỳ", "NT đầu kỳ", "NT cuối kỳ", "Tổng đầu kỳ", "Tổng cuối kỳ", "Chênh lệch SL", "Giá trị giảm ròng", "Trạng thái", "Chênh lệch BV", "Chênh lệch NT", "Giá trị đầu kỳ", "Giá trị cuối kỳ"]; const data = tableDetails.map((item, index) => [index + 1, item.code, item.name, item.price, item.expiry || "—", item.group || "—", item.condition || "—", item.startBV, item.endBV, item.startNT, item.endNT, item.start, item.end, item.diff < 0 ? Math.abs(item.diff) : 0, Math.abs(item.valueDiff), item.status.replace("Số mã ", ""), item.endBV - item.startBV, item.endNT - item.startNT, item.startValue, item.endValue]); const totalRow = ["", "TỔNG", selectedMovement ? "Tổng theo bộ lọc" : "Tổng toàn bộ dữ liệu", "", "", "", "", tableTotals.startBV, tableTotals.endBV, tableTotals.startNT, tableTotals.endNT, tableTotals.start, tableTotals.end, tableTotals.diff, tableTotals.valueDiff, "", tableTotals.endBV - tableTotals.startBV, tableTotals.endNT - tableTotals.startNT, tableTotals.startValue, tableTotals.endValue]; const worksheet = XLSX.utils.aoa_to_sheet([headers, ...data, totalRow]); const range = XLSX.utils.decode_range(worksheet["!ref"] || "A1"); const border = { top: { style: "thin", color: { rgb: "D9E2E8" } }, bottom: { style: "thin", color: { rgb: "D9E2E8" } }, left: { style: "thin", color: { rgb: "D9E2E8" } }, right: { style: "thin", color: { rgb: "D9E2E8" } } }; for (let col = range.s.c; col <= range.e.c; col += 1) { const cell = worksheet[XLSX.utils.encode_cell({ r: 0, c: col })]; if (cell) cell.s = { fill: { fgColor: { rgb: "E8F1F9" } }, font: { bold: true, color: { rgb: "183451" }, sz: 11 }, alignment: { horizontal: "center", vertical: "center", wrapText: true }, border }; } for (let row = 1; row <= range.e.r; row += 1) { for (let col = range.s.c; col <= range.e.c; col += 1) { const cell = worksheet[XLSX.utils.encode_cell({ r: row, c: col })]; if (cell) cell.s = { font: { color: { rgb: "183451" }, sz: 10, bold: row === range.e.r }, fill: { fgColor: { rgb: row === range.e.r ? "E8F7F5" : row % 2 ? "FFFFFF" : "F8FAFC" } }, alignment: { vertical: "center", wrapText: col === 1 }, border }; } } worksheet["!freeze"] = { xSplit: 0, ySplit: 1 }; worksheet["!autofilter"] = { ref: XLSX.utils.encode_range({ s: { r: 0, c: 0 }, e: { r: range.e.r - 1, c: range.e.c } }) }; worksheet["!rows"] = [{ hpt: 30 }, ...data.map(() => ({ hpt: 24 })), { hpt: 22 }]; worksheet["!cols"] = [{ wch: 8 }, { wch: 24 }, { wch: 44 }, { wch: 16 }, { wch: 14 }, { wch: 18 }, { wch: 28 }, ...Array.from({ length: 13 }, () => ({ wch: 15 }))]; const workbook = XLSX.utils.book_new(); XLSX.utils.book_append_sheet(workbook, worksheet, "Tra cứu tồn"); XLSX.writeFile(workbook, selectedMovement ? "tra-cuu-ton-theo-bo-loc.xlsx" : "tra-cuu-ton-toan-bo.xlsx"); };
  return <div className="min-h-full space-y-5 flex flex-col">
    {!embedded && <div className="flex gap-1 border-b border-slate-200">
      <button type="button" onClick={() => setActiveTab("overview")} className={`rounded-t-lg border px-4 py-3 text-sm font-bold ${activeTab === "overview" ? "border-teal-700 bg-teal-700 text-white" : "border-transparent bg-white text-slate-600 hover:bg-slate-50"}`}>
        Tổng quan
      </button>
      <button type="button" onClick={() => setActiveTab("lookup")} className={`rounded-t-lg border px-4 py-3 text-sm font-bold ${activeTab === "lookup" ? "border-teal-700 bg-teal-700 text-white" : "border-transparent bg-white text-slate-600 hover:bg-slate-50"}`}>
        Tra cứu tồn
      </button>
    </div>}
    {activeTab === "overview" ? (
      <div className="min-h-[420px]" aria-label="Tổng quan trống" />
    ) : <div className="dashboard-content space-y-5">
    <section className="inventory-lookup-header rounded-xl border border-slate-200 bg-white p-4 shadow-sm"><div className="flex flex-wrap items-center justify-between gap-4"><div className="flex items-start gap-3"><Database size={30} className="mt-1 text-slate-700" /><div><h1 className="text-2xl font-bold tracking-tight text-slate-900">Tra cứu tồn</h1></div></div><div className="flex flex-col items-end gap-2"><div className="flex flex-wrap items-end justify-end gap-3"><DateField label="Từ ngày" value={pendingFromDate} error={dateErrorField === "from"} onChange={value => { setPendingFromDate(value); setDateError(""); setDateErrorField(""); }} /><DateField label="Đến ngày" value={pendingToDate} error={dateErrorField === "to"} onChange={value => { setPendingToDate(value); setDateError(""); setDateErrorField(""); }} /><button type="button" onClick={() => { updateDateRange(pendingFromDate, pendingToDate, "to"); if (/^\\d{4}-\\d{2}-\\d{2}$/.test(pendingFromDate) && /^\\d{4}-\\d{2}-\\d{2}$/.test(pendingToDate) && pendingToDate > pendingFromDate) { setFromDate(pendingFromDate); setToDate(pendingToDate); persistDates(pendingFromDate, pendingToDate); } }} className="inline-flex h-9 items-center gap-2 rounded-lg bg-teal-700 px-4 text-sm font-bold text-white shadow-sm ring-2 ring-teal-100 hover:bg-teal-800"><Search size={16} /> Tra cứu</button></div><button type="button" onClick={resetDateRange} title="Xóa khoảng thời gian và đưa dashboard về trạng thái chưa tra cứu" className="date-reset-button inline-flex items-center gap-1.5 text-[11px] font-semibold text-slate-500 hover:text-teal-700"><RotateCcw size={13} /> Đặt lại ngày</button><p className="self-start text-[11px] text-slate-500">Chọn khoảng thời gian rồi bấm Tra cứu</p></div></div>{dateError && <p className="mt-2 text-xs font-semibold text-red-600">{dateError}</p>}</section>
<section className="inventory-kpi-grid grid grid-cols-2 gap-3 xl:grid-cols-4"><Metric onClick={() => { setSelectedMovement("Tất cả mã"); setTablePage(1); scrollToDetailTable(); }} label="Số mã đang theo dõi" value={summary.count.toLocaleString("vi-VN")} icon={<BarChart3 size={18} />} />{summary.movements.map(item => <Metric key={item.label} onClick={() => { setSelectedMovement(item.label); setTablePage(1); scrollToDetailTable(); }} label={item.label} value={item.value.toLocaleString("vi-VN")} icon={item.label.includes("giảm") ? <TrendingDown size={18} /> : item.label.includes("tăng") ? <TrendingUp size={18} /> : <CircleAlert size={18} />} />)}</section>
<section className="inventory-summary-charts grid gap-5 xl:grid-cols-3"><ChartCard title="Tổng giá trị CLC"><ValueSummaryChart start={summary.startTotal} end={summary.endTotal} /></ChartCard><ChartCard title="Số lượng tồn BV và NT"><ColumnChart startBV={summary.startBVTotal} endBV={summary.endBVTotal} startNT={summary.startNTTotal} endNT={summary.endNTTotal} /></ChartCard><ChartCard title="Giá trị tồn kho BV và NT"><ColumnChart startBV={summary.startBVValue} endBV={summary.endBVValue} startNT={summary.startNTValue} endNT={summary.endNTValue} moneyValue /></ChartCard></section>
<section className="grid gap-5 xl:grid-cols-2"><ChartCard title="Biến động KPI tồn kho BV + NT"><div className="movement-chart h-[190px] overflow-hidden py-1" style={{ marginTop: -40, marginBottom: -40 }}><KpiTimelineChart points={kpiTimeline} /></div></ChartCard><ChartCard title="Top 10 thuốc giảm tồn nhiều nhất"><PriorityChart details={summary.details} /></ChartCard></section>
<div ref={detailTableRef} className="scroll-mt-4"><ChartCard title="Chi tiết tồn kho theo mã thuốc"><div className="mb-3 flex items-center justify-between gap-3 text-xs text-slate-500"><span className="inline-flex items-center gap-3">{selectedMovement ? `Đang lọc: ${selectedMovement}` : "Tất cả mã thuốc"}{selectedMovement && <button type="button" onClick={() => { setSelectedMovement(null); setTablePage(1); }} className="rounded-lg border border-blue-200 bg-blue-50 px-3 py-1.5 font-semibold text-blue-700 hover:bg-blue-100">Bỏ lọc KPI</button>}</span><div className="flex items-center gap-2"><button type="button" onClick={exportInventoryData} className="inline-flex items-center gap-1.5 rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-1.5 font-bold text-emerald-800 hover:bg-emerald-100"><Download size={14} /> Export data</button></div></div><div className="overflow-auto rounded-lg border border-slate-300"><table className="dashboard-detail-table w-full min-w-[1900px] text-left text-xs"><thead><tr><th>STT</th><th>Mã thuốc</th><th>Tên thuốc</th><th>Đơn giá (VNĐ)</th><th>Hạn dùng hiện tại</th><th>Nhóm CLC</th><th>Thực trạng</th><th>BV đầu kỳ</th><th>BV cuối kỳ</th><th>NT đầu kỳ</th><th>NT cuối kỳ</th><th>Tổng đầu kỳ</th><th>Tổng cuối kỳ</th><th>Chênh lệch SL</th><th>Giá trị giảm ròng</th><th>Trạng thái</th><th>Chênh lệch BV</th><th>Chênh lệch NT</th><th>Giá trị đầu kỳ</th><th>Giá trị cuối kỳ</th></tr></thead><tbody>{visibleTableDetails.map((item, index) => <tr key={item.code}><td className="number-cell serial-cell">{(Math.min(tablePage, tableTotalPages) - 1) * tablePageSize + index + 1}</td><td className="code-cell">{item.code}</td><td className="name-cell">{item.name}</td><td className="number-cell">{money(item.price)}</td><td>{item.expiry || "—"}</td><td>{item.group || "—"}</td><td>{item.condition || "—"}</td><td className="number-cell">{item.startBV}</td><td className="number-cell">{item.endBV}</td><td className="number-cell">{item.startNT}</td><td className="number-cell">{item.endNT}</td><td className="number-cell">{item.start}</td><td className="number-cell">{item.end}</td><td className="number-cell emphasis-cell">{item.diff < 0 ? Math.abs(item.diff) : 0}</td><td className={`number-cell emphasis-cell ${item.valueDiff < 0 ? "negative-cell" : ""}`}>{money(Math.abs(item.valueDiff))}</td><td>{item.status.replace("Số mã ", "")}</td><td className="number-cell">{item.endBV - item.startBV}</td><td className="number-cell">{item.endNT - item.startNT}</td><td className="number-cell">{money(item.startValue)}</td><td className="number-cell">{money(item.endValue)}</td></tr>)}</tbody><tfoot><tr className="dashboard-total-row"><th></th><th colSpan={2}>TỔNG <small>{selectedMovement ? "Tổng theo bộ lọc" : "Tổng toàn bộ dữ liệu"}</small></th><td>—</td><td>—</td><td>—</td><td>—</td><td>{tableTotals.startBV.toLocaleString("vi-VN")}</td><td>{tableTotals.endBV.toLocaleString("vi-VN")}</td><td>{tableTotals.startNT.toLocaleString("vi-VN")}</td><td>{tableTotals.endNT.toLocaleString("vi-VN")}</td><td>{tableTotals.start.toLocaleString("vi-VN")}</td><td>{tableTotals.end.toLocaleString("vi-VN")}</td><td>{tableTotals.diff.toLocaleString("vi-VN")}</td><td>{money(tableTotals.valueDiff)}</td><td>—</td><td>{(tableTotals.endBV - tableTotals.startBV).toLocaleString("vi-VN")}</td><td>{(tableTotals.endNT - tableTotals.startNT).toLocaleString("vi-VN")}</td><td>{money(tableTotals.startValue)}</td><td>{money(tableTotals.endValue)}</td></tr></tfoot></table></div><div className="mt-3 flex flex-wrap items-center justify-between gap-3 text-xs text-slate-500"><span>Hiển thị {tableDetails.length ? (Math.min(tablePage, tableTotalPages) - 1) * tablePageSize + 1 : 0}–{Math.min(Math.min(tablePage, tableTotalPages) * tablePageSize, tableDetails.length)} trong {tableDetails.length} mã</span><div className="flex items-center gap-1"><button type="button" disabled={tablePage <= 1} onClick={() => setTablePage(page => Math.max(1, page - 1))} className="rounded border px-2 py-1 disabled:opacity-40">‹</button><span className="px-2 font-semibold text-slate-700">Trang {Math.min(tablePage, tableTotalPages)}/{tableTotalPages}</span><button type="button" disabled={tablePage >= tableTotalPages} onClick={() => setTablePage(page => Math.min(tableTotalPages, page + 1))} className="rounded border px-2 py-1 disabled:opacity-40">›</button></div></div></ChartCard>
    <DetailPagination currentPage={tablePage} totalPages={tableTotalPages} pageSize={tablePageSize} totalItems={tableDetails.length} onPageChange={setTablePage} onPageSizeChange={(size) => { setTablePageSize(size); setTablePage(1); }} /></div></div>}
  </div>;
}

function DetailPagination({
  className = "",
  currentPage,
  totalPages,
  pageSize,
  totalItems,
  onPageChange,
  onPageSizeChange,
}: {
  className?: string;
  currentPage: number;
  totalPages: number;
  pageSize: number;
  totalItems: number;
  onPageChange: (page: number) => void;
  onPageSizeChange: (size: number) => void;
}) {
  const pages: Array<number | "ellipsis"> = totalPages <= 7
    ? Array.from({ length: totalPages }, (_, index) => index + 1)
    : currentPage <= 3
      ? [1, 2, 3, 4, "ellipsis", totalPages]
      : currentPage >= totalPages - 2
        ? [1, "ellipsis", totalPages - 3, totalPages - 2, totalPages - 1, totalPages]
        : [1, "ellipsis", currentPage - 1, currentPage, currentPage + 1, "ellipsis", totalPages];
  const start = totalItems ? (currentPage - 1) * pageSize + 1 : 0;
  const end = Math.min(currentPage * pageSize, totalItems);
  return <div className={`${className} flex items-center justify-between gap-4 rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs text-slate-500 shadow-sm`}>
    <div className="flex items-center gap-4"><span>Hiển thị {start}–{end} trong {totalItems}</span><label className="flex items-center gap-2">Số dòng <select value={pageSize} onChange={(event) => onPageSizeChange(Number(event.target.value))} className="rounded border border-slate-300 bg-white px-2 py-1"><option value={15}>15</option><option value={25}>25</option><option value={50}>50</option><option value={100}>100</option></select></label></div>
    <div className="flex items-center gap-1"><button type="button" disabled={currentPage === 1} onClick={() => onPageChange(1)} className="rounded border px-2 py-1 disabled:opacity-40">«</button><button type="button" disabled={currentPage === 1} onClick={() => onPageChange(currentPage - 1)} className="rounded border px-2 py-1 disabled:opacity-40">‹</button>{pages.map((page, index) => page === "ellipsis" ? <span key={`ellipsis-${index}`} className="px-1">…</span> : <button type="button" key={page} onClick={() => onPageChange(page)} className={`min-w-7 rounded border px-2 py-1 ${currentPage === page ? "border-blue-700 bg-blue-700 text-white" : "border-slate-300 bg-white"}`}>{page}</button>)}<button type="button" disabled={currentPage === totalPages} onClick={() => onPageChange(currentPage + 1)} className="rounded border px-2 py-1 disabled:opacity-40">›</button><button type="button" disabled={currentPage === totalPages} onClick={() => onPageChange(totalPages)} className="rounded border px-2 py-1 disabled:opacity-40">»</button></div>
  </div>;
}

function LegacyDateField({ label, value, error, onChange }: { label: string; value: string; error: boolean; onChange: (value: string) => void }) {
  const display = value.includes("-") ? displayDateInput(value) : value;
  const commit = (raw: string) => onChange(normalizeDateInput(raw));
  return <div className="flex items-center gap-2"><div className="flex shrink-0 items-center gap-1.5 text-xs font-bold text-slate-600"><span>{label}</span></div><div className="relative w-full max-w-[190px]"><input aria-label={label} type="text" inputMode="numeric" placeholder="Nhập ddmmyyyy → Enter" maxLength={10} value={display} onChange={event => onChange(event.target.value.replace(/\D/g, "").slice(0, 8))} onKeyDown={event => { if (event.key === "Enter") commit(event.currentTarget.value); }} onBlur={event => commit(event.currentTarget.value)} className={`w-full rounded-lg border px-2.5 py-1.5 pr-9 text-center text-[11px] font-normal text-blue-700 outline-none placeholder:text-slate-400 ${error ? "border-red-400 bg-red-50 ring-2 ring-red-200" : "border-amber-200 bg-amber-50"}`} /><CalendarDays size={15} className="pointer-events-none absolute right-2 top-1/2 z-10 -translate-y-1/2 text-slate-500" /><input aria-label={`Chọn ${label}`} type="date" value={value.includes("-") ? value : ""} onChange={event => onChange(event.target.value)} onWheel={event => { if (!value.includes("-")) return; event.preventDefault(); onChange(shiftMonth(value, event.deltaY < 0 ? 1 : -1)); }} className="absolute right-1 top-1/2 z-20 h-7 w-7 -translate-y-1/2 cursor-pointer opacity-0" /></div></div>;
}

function DateField({ label, value, error, onChange }: { label: string; value: string; error: boolean; onChange: (value: string) => void }) {
  const [open, setOpen] = useState(false);
  const [yearMode, setYearMode] = useState(false);
  const safeValue = normalizeStoredDate(value);
  const parsed = safeValue ? new Date(`${safeValue}T00:00:00`) : new Date();
  const [month, setMonth] = useState(new Date(parsed.getFullYear(), parsed.getMonth(), 1));
  const containerRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const close = (event: MouseEvent) => { if (containerRef.current && !containerRef.current.contains(event.target as Node)) setOpen(false); };
    document.addEventListener("mousedown", close);
    return () => document.removeEventListener("mousedown", close);
  }, []);
  const firstDay = new Date(month.getFullYear(), month.getMonth(), 1).getDay();
  const daysInMonth = new Date(month.getFullYear(), month.getMonth() + 1, 0).getDate();
  const choose = (day: number) => { onChange(`${month.getFullYear()}-${String(month.getMonth() + 1).padStart(2, "0")}-${String(day).padStart(2, "0")}`); setOpen(false); };
  const display = displayDateInput(safeValue);
  return <div className="flex items-center gap-2"><span className="shrink-0 text-xs font-bold text-slate-600">{label}</span><div ref={containerRef} className="relative w-full max-w-[150px]"><div className="relative"><input aria-label={label} type="text" inputMode="numeric" placeholder="dd/mm/yyyy" maxLength={10} value={display} onChange={event => onChange(event.target.value.replace(/\D/g, "").slice(0, 8))} onKeyDown={event => { if (event.key === "Enter") onChange(normalizeStoredDate(event.currentTarget.value)); }} onBlur={event => { const normalized = normalizeStoredDate(event.currentTarget.value); if (normalized) onChange(normalized); }} className={`w-full rounded-lg border bg-white px-2.5 py-1.5 pr-9 text-center text-[12px] font-medium text-slate-700 outline-none placeholder:text-slate-400 ${error ? "border-red-400 ring-2 ring-red-200" : "border-blue-600 ring-2 ring-blue-200 bg-white"}`} /><button type="button" aria-label={`Mở lịch ${label}`} onClick={() => { setMonth(new Date(parsed.getFullYear(), parsed.getMonth(), 1)); setOpen(current => !current); }} className="absolute right-1 top-1/2 z-10 -translate-y-1/2 rounded p-1 text-slate-500 hover:bg-slate-100"><CalendarDays size={15} /></button></div>{open && <div onWheel={event => { event.preventDefault(); setMonth(current => new Date(current.getFullYear(), current.getMonth() + (event.deltaY > 0 ? 1 : -1), 1)); }} className="absolute left-0 top-10 z-50 w-64 rounded-xl border border-slate-200 bg-white p-3 text-slate-800 shadow-xl"><div className="flex items-center justify-between"><button type="button" onClick={() => setMonth(current => new Date(current.getFullYear(), current.getMonth() - 1, 1))} className="rounded px-2 py-1 text-lg hover:bg-slate-100">‹</button><button type="button" onClick={() => setYearMode(current => !current)} className="rounded px-2 py-1 text-sm font-bold capitalize hover:bg-slate-100">{month.toLocaleDateString("vi-VN", { month: "long", year: "numeric" })}</button><button type="button" onClick={() => setMonth(current => new Date(current.getFullYear(), current.getMonth() + 1, 1))} className="rounded px-2 py-1 text-lg hover:bg-slate-100">›</button></div>{yearMode ? <div className="mt-2 grid max-h-48 grid-cols-3 gap-1 overflow-y-auto">{Array.from({ length: 21 }, (_, index) => month.getFullYear() - 10 + index).map(year => <button type="button" key={year} onClick={() => { setMonth(new Date(year, month.getMonth(), 1)); setYearMode(false); }} className={`rounded px-2 py-2 text-xs ${year === month.getFullYear() ? "bg-teal-50 font-bold text-teal-700" : "hover:bg-slate-100"}`}>{year}</button>)}</div> : <div className="mt-2 grid grid-cols-7 gap-1 text-center text-xs"><div className="col-span-7 grid grid-cols-7 text-slate-400">{["CN", "T2", "T3", "T4", "T5", "T6", "T7"].map(day => <span key={day}>{day}</span>)}</div>{Array.from({ length: 42 }, (_, index) => index - firstDay + 1).map((day, index) => { const valid = day > 0 && day <= daysInMonth; const dateValue = valid ? `${month.getFullYear()}-${String(month.getMonth() + 1).padStart(2, "0")}-${String(day).padStart(2, "0")}` : ""; return <button type="button" disabled={!valid} key={`${month.getTime()}-${index}`} onClick={() => valid && choose(day)} className={`h-7 rounded ${!valid ? "text-slate-200" : safeValue === dateValue ? "bg-teal-600 font-bold text-white" : "hover:bg-slate-100"}`}>{valid ? day : ""}</button>; })}</div>}</div>}</div></div>;
}

function Metric({ label, value, icon, onClick }: { label: string; value: string; icon: React.ReactNode; onClick?: () => void }) { const isDecrease = label.includes("giảm"); const isIncrease = label.includes("tăng"); const isSteady = label.includes("đứng yên"); const tone = isDecrease ? "decrease" : isIncrease || isSteady ? "increase" : "tracking"; const note = isDecrease ? "Tín hiệu tích cực" : isIncrease || isSteady ? "Cần kiểm tra" : "100% tổng mã"; const badge = isDecrease ? "Tích cực" : isIncrease || isSteady ? "Cảnh báo" : "Theo dõi"; return <button type="button" onClick={onClick} className={`metric-compact metric-${tone} ${onClick ? "cursor-pointer" : ""}`}><span className="metric-icon">{icon}</span><span className="metric-content"><span className="metric-label">{label}</span><strong>{value}</strong><small>{note}</small></span><span className="metric-badge">{badge}</span></button>; }
function PriorityChart({ details }: { details: ChangeDetail[] }) { const items = details.filter(item => item.valueDiff < 0).sort((a, b) => Math.abs(b.diff) - Math.abs(a.diff)).slice(0, 10); const max = Math.max(...items.map(item => Math.abs(item.diff)), 1); const step = Math.max(100, Math.ceil(max / 5 / 100) * 100); const axisMax = step * 5; const colors = ["#ef4444", "#ef4444", "#f97316", "#f97316", "#f59e0b", "#f59e0b", "#fbbf24", "#fbbf24", "#fde047", "#fde047"]; return <div className="priority-chart"><p className="priority-note">10 thuốc có số lượng tồn giảm nhiều nhất giữa đầu kỳ và cuối kỳ.</p><div className="priority-rows">{items.map((item, index) => <div className="priority-row" key={item.code}><span className="priority-label" title={`${item.code} — ${item.name || "Chưa có tên thuốc"}`}><b>{index + 1}.</b> {item.code} ({item.name || "—"})</span><div className="priority-track"><div className="priority-bar" style={{ width: `${Math.abs(item.diff) / axisMax * 100}%`, background: colors[index] }} /></div><strong className="priority-value" title={`Đầu kỳ: ${item.start.toLocaleString("vi-VN")} | Cuối kỳ: ${item.end.toLocaleString("vi-VN")} | Giảm: ${Math.abs(item.diff).toLocaleString("vi-VN")}`}>{Math.abs(item.diff).toLocaleString("vi-VN")}</strong></div>)}</div><div className="priority-axis"><span>0</span><span>{step.toLocaleString("vi-VN")}</span><span>{(step * 2).toLocaleString("vi-VN")}</span><span>{(step * 3).toLocaleString("vi-VN")}</span><span>{(step * 4).toLocaleString("vi-VN")}</span><span>{axisMax.toLocaleString("vi-VN")}</span></div><p className="priority-axis-title">Số lượng giảm</p></div>; }
function DonutMovementChart({ details }: { details: ChangeDetail[] }) { const locations = [{ label: "BV", key: "BV" as const }, { label: "NT", key: "NT" as const }]; const segments = [["Giảm tồn", "#22c55e"], ["Đứng yên", "#94a3b8"], ["Tăng tồn", "#ef4444"]] as const; const classify = (location: "BV" | "NT") => details.reduce((result, item) => { const start = location === "BV" ? item.startBV : item.startNT; const end = location === "BV" ? item.endBV : item.endNT; const status = end < start ? "Giảm tồn" : end > start ? "Tăng tồn" : "Đứng yên"; result[status] += 1; return result; }, { "Giảm tồn": 0, "Đứng yên": 0, "Tăng tồn": 0 } as Record<string, number>); const rows = locations.map(({ label, key }) => ({ label, items: classify(key) })); const totals = rows.reduce((result, row) => { segments.forEach(([status]) => { result[status] += row.items[status]; }); return result; }, { "Giảm tồn": 0, "Đứng yên": 0, "Tăng tồn": 0 } as Record<string, number>); const totalAll = Math.max(Object.values(totals).reduce((sum, value) => sum + value, 0), 1); return <div className="movement-donut-chart"><div className="movement-donut-legend">{segments.map(([key, color]) => <span key={key}><i className={`movement-status-dot ${key === "Giảm tồn" ? "status-decrease" : key === "Đứng yên" ? "status-steady" : "status-increase"}`} />{key}</span>)}</div><div className="movement-donut-grid">{rows.map(row => { const rawTotal = Object.values(row.items).reduce((sum, value) => sum + value, 0); const total = Math.max(rawTotal, 1); let cursor = 0; const hasData = Object.values(row.items).some(value => value > 0); const stops = hasData ? segments.map(([status, color]) => { const start = cursor; cursor += row.items[status] / total * 100; return `${color} ${start}% ${cursor}%`; }).join(", ") : "#e2e8f0 0% 100%"; return <div key={row.label} className="movement-donut-card"><div className="movement-donut" style={{ background: `conic-gradient(${stops})` }}><div className="movement-donut-hole"><strong>{rawTotal.toLocaleString("vi-VN")}</strong><span>{row.label}</span></div></div><div className="movement-donut-stats">{segments.map(([status, color]) => <div key={status}><i className={`movement-status-dot ${status === "Giảm tồn" ? "status-decrease" : status === "Đứng yên" ? "status-steady" : "status-increase"}`} /><span>{status}</span><b>{row.items[status].toLocaleString("vi-VN")} ({Math.round(row.items[status] / total * 1000) / 10}%)</b></div>)}</div></div>; })}</div><div className="movement-donut-summary">{segments.map(([status, color]) => <div key={status}><i style={{ background: color }} /><span>{status}</span><b>{totals[status].toLocaleString("vi-VN")}</b><small>{Math.round(totals[status] / totalAll * 1000) / 10}% tổng BV + NT</small></div>)}</div></div>; }
function KpiTimelineChart({ points }: { points: KpiTimelinePoint[] }) {
  const series = [["decrease", "Giảm tồn", "#22c55e"], ["steady", "Đứng yên", "#94a3b8"], ["increase", "Tăng tồn", "#ef4444"]] as const;
  const rawMax = Math.max(1, ...points.flatMap((point) => series.map(([key]) => point[key])));
  const step = rawMax <= 50 ? 10 : rawMax <= 200 ? 50 : rawMax <= 1000 ? 100 : rawMax <= 5000 ? 500 : 1000;
  const axisMax = Math.max(step, Math.ceil(rawMax / step) * step);
  const width = 560; const height = 210; const pad = { left: 48, right: 18, top: 18, bottom: 38 };
  const x = (index: number) => pad.left + (points.length <= 1 ? 0 : index / (points.length - 1)) * (width - pad.left - pad.right);
  const y = (value: number) => height - pad.bottom - value / axisMax * (height - pad.top - pad.bottom);
  return <div className="space-y-2 py-2">
    {points.length ? <svg viewBox={`0 0 ${width} ${height}`} className="-mt-3 h-32 w-full" role="img" aria-label="Biểu đồ biến động KPI tồn kho BV và NT">
      {Array.from({ length: Math.floor(axisMax / step) + 1 }, (_, index) => index * step).map((tick) => <g key={tick}><line x1={pad.left} x2={width - pad.right} y1={y(tick)} y2={y(tick)} stroke="#dbe5ec" strokeDasharray="3 3" /><text x={pad.left - 8} y={y(tick) + 4} textAnchor="end" fontSize="10" fill="#64748b">{tick.toLocaleString("vi-VN")}</text></g>)}
      <line x1={pad.left} x2={width - pad.right} y1={height - pad.bottom} y2={height - pad.bottom} stroke="#64748b" />
      <line x1={pad.left} x2={pad.left} y1={pad.top} y2={height - pad.bottom} stroke="#64748b" />
      <text x="12" y={height / 2} transform={`rotate(-90 12 ${height / 2})`} textAnchor="middle" fontSize="10" fill="#475569">Số mã thuốc</text>
      {series.flatMap(([key, , color]) => points.map((point, index) => <g key={`guide-${key}-${index}`} opacity="0.28"><line x1={pad.left} x2={x(index)} y1={y(point[key])} y2={y(point[key])} stroke={color} strokeDasharray="2 3" /><line x1={x(index)} x2={x(index)} y1={y(point[key])} y2={height - pad.bottom} stroke={color} strokeDasharray="2 3" /></g>))}
      {series.map(([key, label, color]) => <g key={key}><polyline fill="none" stroke={color} strokeWidth="3" points={points.map((point, index) => `${x(index)},${y(point[key])}`).join(" ")} />{points.map((point, index) => <g key={`${key}-${index}`}><circle cx={x(index)} cy={y(point[key])} r="4" fill="white" stroke={color} strokeWidth="2" /><text x={x(index)} y={y(point[key]) - 9} textAnchor="middle" fontSize="9" fontWeight="600" fill={color}>{point[key].toLocaleString("vi-VN")}</text></g>)}</g>)}
      {points.map((point, index) => <text key={point.label} x={x(index)} y={height - 10} textAnchor={index === 0 ? "start" : index === points.length - 1 ? "end" : "middle"} fontSize="10" fill="#64748b">{point.label}</text>)}
    </svg> : <div className="flex h-48 items-center justify-center text-sm text-slate-500">Chưa có đủ mốc tồn CLC để hiển thị biểu đồ.</div>}
    <div className="flex w-full flex-wrap justify-center gap-y-3 px-3 text-xs" style={{ columnGap: 40 }}>{series.map(([, label, color]) => <span key={label} className="flex min-w-[110px] items-center justify-center gap-2"><span aria-hidden="true" style={{ display: "inline-block", width: 12, height: 12, borderRadius: "9999px", backgroundColor: color, flexShrink: 0 }} /><span aria-hidden="true" style={{ display: "inline-block", width: 22, height: 4, borderRadius: "9999px", backgroundColor: color, flexShrink: 0 }} /><b style={{ color }}>{label}</b></span>)}</div>
  </div>;
}

function CombinedMovementBarChart({ details }: { details: ChangeDetail[] }) {
  const segments = [["Giảm tồn", "#22c55e"], ["Đứng yên", "#94a3b8"], ["Tăng tồn", "#ef4444"]] as const;
  const items = details.reduce((result, item) => {
    const start = item.startBV + item.startNT;
    const end = item.endBV + item.endNT;
    const key = end < start ? "Giảm tồn" : end > start ? "Tăng tồn" : "Đứng yên";
    result[key] += 1;
    return result;
  }, { "Giảm tồn": 0, "Đứng yên": 0, "Tăng tồn": 0 } as Record<string, number>);
  const total = Math.max(Object.values(items).reduce((sum, value) => sum + value, 0), 1);
  return <div className="space-y-4 py-3">
    <div className="flex h-12 w-full overflow-hidden rounded-lg bg-slate-100 shadow-inner">
      {segments.map(([key, color]) => <div key={key} className="flex items-center justify-center text-xs font-bold text-white transition-all" style={{ width: `${items[key] / total * 100}%`, minWidth: items[key] ? "8%" : 0, background: color }}>{items[key] ? `${Math.round(items[key] / total * 100)}%` : ""}</div>)}
    </div>
    <div className="grid grid-cols-3 gap-2 text-xs">{segments.map(([key, color]) => <div key={key} className="rounded-lg border border-slate-200 bg-slate-50 p-2"><div className="mb-1 flex items-center gap-1.5 font-semibold text-slate-600"><i className="h-2.5 w-2.5 rounded-full" style={{ background: color }} />{key}</div><strong className="text-base text-slate-800">{items[key].toLocaleString("vi-VN")}</strong><span className="ml-1 text-slate-500">({Math.round(items[key] / total * 1000) / 10}%)</span></div>)}</div>
    <p className="text-center text-xs text-slate-500">{total.toLocaleString("vi-VN")} mã thuốc · BV + NT</p>
  </div>;
}

function CombinedDonutMovementChart({ details }: { details: ChangeDetail[] }) {
  const segments = [["Giảm tồn", "#22c55e"], ["Đứng yên", "#94a3b8"], ["Tăng tồn", "#ef4444"]] as const;
  const items = details.reduce((result, item) => {
    const start = item.startBV + item.startNT;
    const end = item.endBV + item.endNT;
    const key = end < start ? "Giảm tồn" : end > start ? "Tăng tồn" : "Đứng yên";
    result[key] += 1;
    return result;
  }, { "Giảm tồn": 0, "Đứng yên": 0, "Tăng tồn": 0 } as Record<string, number>);
  const total = Math.max(Object.values(items).reduce((sum, value) => sum + value, 0), 1);
  let cursor = 0;
  const stops = segments.map(([key, color]) => {
    const start = cursor;
    cursor += items[key] / total * 100;
    return `${color} ${start}% ${cursor}%`;
  }).join(", ");
  return <div className="movement-donut-chart">
    <div className="movement-donut-legend">{segments.map(([key]) => <span key={key}><i className={`movement-status-dot ${key === "Giảm tồn" ? "status-decrease" : key === "Đứng yên" ? "status-steady" : "status-increase"}`} />{key}</span>)}</div>
    <div className="flex items-center justify-center gap-8 py-3">
      <div className="movement-donut" style={{ background: `conic-gradient(${stops})` }}><div className="movement-donut-hole"><strong>{details.length.toLocaleString("vi-VN")}</strong><span>BV + NT</span></div></div>
      <div className="space-y-2 text-xs">{segments.map(([key, color]) => <div key={key} className="flex min-w-[150px] items-center justify-between gap-4"><span className="flex items-center gap-2"><i className="movement-status-dot" style={{ background: color }} />{key}</span><b>{items[key].toLocaleString("vi-VN")} ({Math.round(items[key] / total * 1000) / 10}%)</b></div>)}</div>
    </div>
    <p className="text-center text-xs text-slate-500">Tính theo tổng tồn kho của bệnh viện và nhà thuốc</p>
  </div>;
}

function MovementBar({ label, summary, location }: { label: string; summary: { details: ChangeDetail[] }; location: "BV" | "NT" }) { const items = summary.details.reduce((result, item) => { const start = location === "BV" ? item.startBV : item.startNT; const end = location === "BV" ? item.endBV : item.endNT; const key = end < start ? "Giảm tồn" : end > start ? "Tăng tồn" : "Đứng yên"; result[key] += 1; return result; }, { "Giảm tồn": 0, "Đứng yên": 0, "Tăng tồn": 0 } as Record<string, number>); const total = Math.max(Object.values(items).reduce((sum, value) => sum + value, 0), 1); const segments = [["Giảm tồn", "#22c55e"], ["Đứng yên", "#94a3b8"], ["Tăng tồn", "#ef4444"]] as const; return <div className="movement-row"><span className="movement-row-label">{label}</span><div className="movement-bar">{segments.map(([key, color]) => <div key={key} className="movement-segment" style={{ width: `${items[key] / total * 100}%`, background: color }}>{items[key] ? <><b>{Math.round(items[key] / total * 1000) / 10}%</b><span>({items[key].toLocaleString("vi-VN")})</span></> : null}</div>)}</div></div>; }
function ValueBar({ label, value, max, color, displayValue }: { label: string; value: number; max: number; color: string; displayValue?: string }) { return <div><div className="mb-1 flex justify-between text-xs font-semibold text-slate-600"><span>{label}</span><span>{displayValue ?? money(value)}</span></div><div className="h-4 overflow-hidden rounded-full bg-slate-100"><div className="h-full rounded-full" style={{ width: `${max ? value / max * 100 : 0}%`, background: color }} /></div></div>; }
function ValueCard({ label, value }: { label: string; value: string }) { return <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm"><p className="text-xs font-bold uppercase text-slate-500">{label}</p><strong className="mt-2 block text-lg text-teal-700">{value}</strong></div>; }
function ChartCard({ title, children }: { title: string; children: React.ReactNode }) { const chartClass = title === "Số mã theo biến động" ? "movement-chart-card" : title === "Top 10 thuốc có giá trị giảm tồn lớn nhất" ? "top10-chart-card" : title === "So sánh giá trị tồn BV và NT" ? "comparison-chart-card" : ""; const Icon = title.includes("Số lượng") ? BarChart3 : title.includes("Giá trị") ? Database : title.includes("Biến động") ? ListFilter : Award; const note = title.includes("Biến động") ? "(Phân tích riêng BV và NT; KPI tổng hợp tồn BV + NT)" : title.includes("Top 10") ? "(Thuốc có số lượng tồn giảm nhiều nhất giữa đầu kỳ và cuối kỳ)" : ""; return <section className={`chart-card rounded-xl border border-slate-200 bg-white shadow-sm ${chartClass}`}><div className="chart-card-header"><Icon size={21} /><div><h2>{title}</h2>{note && <p>{note}</p>}</div></div><div className="chart-card-body">{children}</div></section>; }
function ValueSummaryChart({ start, end }: { start: number; end: number }) { const reduction = Math.max(start - end, 0); const values = [start, end, reduction]; const labels = ["Đầu kỳ", "Cuối kỳ", "Giảm ròng"]; const colors = ["#0f8b8d", "#075985", "#ef4444"]; const rawMax = Math.max(...values, 1); const base = 100000000; const step = Math.max(base, Math.ceil(rawMax / 5 / base) * base); const axisMax = step * 5; const format = (value: number) => new Intl.NumberFormat("vi-VN").format(value); const ticks = [axisMax, step * 4, step * 3, step * 2, step, 0]; return <div className="inventory-column-chart"><div className="inventory-column-axis-title">Giá trị (VND)</div><div className="inventory-column-body"><div className="inventory-column-y-axis">{ticks.map((tick, index) => <span key={index}>{format(tick)}</span>)}</div><div className="inventory-column-plot">{values.map((value, index) => <div key={labels[index]} className="inventory-column-item"><strong>{format(value)}</strong><div className="inventory-column-bar" style={{ height: `${value / axisMax * 100}%`, background: colors[index] }} /><span>{labels[index]}</span></div>)}</div></div><div className="inventory-column-legend"><span><i style={{ background: colors[0] }} />CLC đầu kỳ</span><span><i style={{ background: colors[1] }} />CLC cuối kỳ</span><span><i style={{ background: colors[2] }} />Chênh lệch giảm ròng</span></div></div>; }
function ColumnChart({ startBV, endBV, startNT, endNT, moneyValue = false }: { startBV: number; endBV: number; startNT: number; endNT: number; moneyValue?: boolean }) { const values = [startBV, endBV, startNT, endNT]; const rawMax = Math.max(...values, 1); const base = moneyValue ? 100000000 : 5000; const step = Math.max(base, Math.ceil(rawMax / 5 / base) * base); const axisMax = step * 5; const labels = ["BV đầu kỳ", "BV cuối kỳ", "NT đầu kỳ", "NT cuối kỳ"]; const colors = ["#0f8b8d", "#075985", "#fbbf24", "#f97316"]; const format = (value: number) => new Intl.NumberFormat("vi-VN").format(value); const ticks = [axisMax, step * 4, step * 3, step * 2, step, 0]; return <div className="inventory-column-chart"><div className="inventory-column-axis-title">{moneyValue ? "Giá trị (VND)" : "Số lượng"}</div><div className="inventory-column-body"><div className="inventory-column-y-axis">{ticks.map((tick, index) => <span key={index}>{format(tick)}</span>)}</div><div className="inventory-column-plot">{values.map((value, index) => <div key={labels[index]} className="inventory-column-item"><strong>{format(value)}</strong><div className="inventory-column-bar" style={{ height: `${value / axisMax * 100}%`, background: colors[index] }} /><span>{labels[index]}</span></div>)}</div></div><div className="inventory-column-legend"><span><i style={{ background: colors[0] }} />Bệnh viện (BV)</span><span><i style={{ background: colors[2] }} />Nhà thuốc (NT)</span></div></div>; }




