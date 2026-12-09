"use client";

export const dynamic = "force-dynamic";

import { Suspense, useEffect, useMemo, useRef, useState } from "react";
import { useSearchParams } from "next/navigation";
import {
  Columns3,
  Download,
  CalendarDays,
  Search,
  Pencil,
  Pill as PillIcon,
  Plus,
  Trash2,
  Upload,
  X,
} from "lucide-react";
import * as XLSX from "xlsx-js-style";

type Medicine = {
  id: number;
  code: string;
  name: string;
  price?: string;
  expiry: string;
  group: string;
  condition?: string;
  stock: string;
  custom: Record<string, string>;
};

// MySQL rows may not contain the optional inventory fields that older local
// snapshots had. Normalize them at the API boundary so one incomplete row
// cannot crash the whole products page.
const normalizeMedicine = (value: Partial<Medicine> & Record<string, unknown>): Medicine => ({
  id: Number(value.id ?? 0),
  code: String(value.code ?? ""),
  name: String(value.name ?? ""),
  price: value.price == null ? "" : String(value.price),
  expiry: String(value.expiry ?? ""),
  group: String(value.group ?? ""),
  condition: value.condition == null ? "" : String(value.condition),
  stock: String(value.stock ?? ""),
  custom: {
    ...(value.custom && typeof value.custom === "object" && !Array.isArray(value.custom)
      ? (value.custom as Record<string, string>)
      : {}),
    // MySQL stores CLC inventory as fixed fields. Expose them through the
    // existing custom-column UI so BV/NT values are visible in every period.
    ...(value.bv_stock_opening != null ? { "Tồn CLC BV 15/11": String(value.bv_stock_opening) } : {}),
    ...(value.nt_stock_opening != null ? { "Tồn CLC NT 15/11": String(value.nt_stock_opening) } : {}),
    ...(value.bv_stock_closing != null ? { "Tồn CLC BV 22/11": String(value.bv_stock_closing) } : {}),
    ...(value.nt_stock_closing != null ? { "Tồn CLC NT 22/11": String(value.nt_stock_closing) } : {}),
  },
});
type ReplacementMedicine = {
  id: number;
  code: string;
  atc: string;
  routeCode: string;
  name: string;
  routeName: string;
};
type ReplacementImportRow = ReplacementMedicine & { issues: string[] };

// Keep the UI model independent from the database column names. MySQL exposes
// atc_code/route_code while the replacement table uses the shorter UI names.
const normalizeReplacementMedicine = (
  value: Partial<ReplacementMedicine> & Record<string, unknown>,
): ReplacementMedicine => ({
  id: Number(value.id ?? 0),
  code: String(value.code ?? value.medicine_code ?? ""),
  atc: String(value.atc ?? value.atc_code ?? ""),
  routeCode: String(value.routeCode ?? value.route_code ?? ""),
  name: String(value.name ?? value.active_ingredient ?? ""),
  routeName: String(value.routeName ?? value.route_name ?? value.administration_route ?? ""),
});
type InventoryPeriod = {
  key: string;
  label: string;
  status: "DRAFT" | "CLOSED";
};
const columns = [
  "Mã thuốc",
  "Tên thuốc",
  "Đơn giá (VNĐ)",
  "Hạn dùng hiện tại",
  "Nhóm CLC",
  "Thực trạng",
];
const fallback: Medicine[] = [];

function ProductsContent() {
  const searchParams = useSearchParams();
  const tabParam = searchParams.get("tab");
  const activeTab: "expiry" | "lookup" =
    tabParam === "lookup"
      ? "lookup"
      : "expiry";
  const [rows, setRows] = useState<Medicine[]>([]);
  const [dataLoaded, setDataLoaded] = useState(false);
  const [replacementRows, setReplacementRows] = useState<ReplacementMedicine[]>(
    [],
  );
  const [extraColumns, setExtraColumns] = useState<string[]>([
    "Tồn CLC BV 15/11",
    "Tồn CLC NT 15/11",
    "Tồn CLC BV 22/11",
    "Tồn CLC NT 22/11",
  ]);
  const [currentPeriod, setCurrentPeriod] = useState<InventoryPeriod>({
    key: "2026-11",
    label: "Tháng 11/2026",
    status: "DRAFT",
  });
  const [periods, setPeriods] = useState<InventoryPeriod[]>([]);
  const [showPeriodForm, setShowPeriodForm] = useState(false);
  const [newPeriodYear, setNewPeriodYear] = useState("2026");
  const [newPeriodMonth, setNewPeriodMonth] = useState("12");
  const [periodNotice, setPeriodNotice] = useState("");
  const effectiveExtraColumns = useMemo(
    () => Array.from(new Set(extraColumns)),
    [extraColumns],
  );
  const [query, setQuery] = useState("");
  const [searchColumn, setSearchColumn] = useState("code");
  const [days, setDays] = useState("");
  const [replacementQuery, setReplacementQuery] = useState("");
  const [groupFilter, setGroupFilter] = useState<string | null>(null);
  const [prefixFilter, setPrefixFilter] = useState<string | null>(null);
  const [page, setPage] = useState(1);
  const [newColumnType, setNewColumnType] = useState("BV");
  const [newColumnPeriod, setNewColumnPeriod] = useState("");
  const [showColumnForm, setShowColumnForm] = useState(false);
  const [showExportMenu, setShowExportMenu] = useState(false);
  const [showDeleteConfirm, setShowDeleteConfirm] = useState(false);
  const [editing, setEditing] = useState<Medicine | null>(null);
  const [showForm, setShowForm] = useState(false);
  const [selectedIds, setSelectedIds] = useState<number[]>([]);
  const [selectedRow, setSelectedRow] = useState<Medicine | null>(null);
  const [selectedReplacement, setSelectedReplacement] = useState<ReplacementMedicine | null>(null);
  const [detailTab, setDetailTab] = useState<"info" | "edit">("info");
  const [columnToDelete, setColumnToDelete] = useState<string | null>(null);
  const [columnNotice, setColumnNotice] = useState("");
  const [pageSize, setPageSize] = useState(15);
  const [showSearch, setShowSearch] = useState(false);
  // Do not persist the initial empty React state while the seed/snapshot is loading.
  // Without this guard a remount (for example after logout/login) could overwrite
  // the user's last snapshot before the async fetch had finished.
  const storageInitialized = useRef(false);
  const topScrollRef = useRef<HTMLDivElement>(null);
  const tableScrollRef = useRef<HTMLDivElement>(null);
  const syncTopScroll = () => {
    if (topScrollRef.current && tableScrollRef.current)
      tableScrollRef.current.scrollLeft = topScrollRef.current.scrollLeft;
  };
  const syncTableScroll = () => {
    if (topScrollRef.current && tableScrollRef.current)
      topScrollRef.current.scrollLeft = tableScrollRef.current.scrollLeft;
  };

  useEffect(() => {
    const activePeriodKey =
      localStorage.getItem("mediguard_active_period") || "2026-11";
    const savedPeriods = localStorage.getItem("mediguard_inventory_periods");
    if (savedPeriods) {
      try {
        const parsed = JSON.parse(savedPeriods) as InventoryPeriod[];
        setPeriods(parsed);
        const savedCurrent =
          parsed.find((period) => period.key === activePeriodKey) ||
          parsed.find((period) => period.status === "DRAFT") ||
          parsed[0];
        if (savedCurrent) setCurrentPeriod(savedCurrent);
      } catch {
        /* Start with the default period if storage is invalid. */
      }
    }
    fetch("/api/medicines")
      .then((response) => response.json())
      .then((data) => {
        const incoming = Array.isArray(data) ? data : [];
        try {
          const saved = JSON.parse(
            localStorage.getItem("mediguard_inventory_snapshots") || "{}",
          )[activePeriodKey];
          if (saved?.rows) {
            // MySQL is the source of truth for the medicine fields. Merge the
            // saved snapshot only for local/custom columns so an old snapshot
            // cannot overwrite newly migrated price, expiry, CLC and stock data.
            const savedByCode = new Map(
              saved.rows.map((row: Record<string, unknown>) => [String(row.code ?? ""), row]),
            );
            setRows(
              incoming.map((row) => {
                const savedRow = savedByCode.get(String(row.code ?? ""));
                return normalizeMedicine({
                  ...(savedRow && typeof savedRow === "object" ? savedRow : {}),
                  ...row,
                  custom: { ...row.custom, ...((savedRow as { custom?: Record<string, unknown> } | null)?.custom ?? {}) },
                });
              }),
            );
            setExtraColumns(saved.extraColumns || []);
          } else setRows(incoming.map((row) => normalizeMedicine(row)));
        } catch {
          setRows(incoming.map((row) => normalizeMedicine(row)));
        }
        // Mark the store ready only after the persisted snapshot (or seed fallback)
        // has been selected. Subsequent edits are persisted by the effect below.
        storageInitialized.current = true;
        setDataLoaded(true);
      })
      .catch(() => {
        setRows(fallback);
        storageInitialized.current = true;
        setDataLoaded(true);
      });
    fetch("/api/replacement-medicines")
      .then((response) => response.json())
      .then((data) =>
        setReplacementRows(
          Array.isArray(data)
            ? data.map((row) => normalizeReplacementMedicine(row))
            : [],
        ),
      )
      .catch(() => setReplacementRows([]));
  }, []);

  // Keep every inventory mutation durable, not only row deletion. This covers
  // edits, imports, custom columns and period changes across logout/login and
  // browser refreshes. The seed API remains a first-install fallback only.
  useEffect(() => {
    if (!dataLoaded || !storageInitialized.current) return;
    savePeriodSnapshot(currentPeriod, rows, effectiveExtraColumns);
  }, [dataLoaded, currentPeriod, rows, effectiveExtraColumns]);
  const savePeriodSnapshot = (
    period: InventoryPeriod,
    periodRows: Medicine[],
    periodColumns: string[],
  ) => {
    const saved = JSON.parse(
      localStorage.getItem("mediguard_inventory_snapshots") || "{}",
    );
    saved[period.key] = {
      period,
      rows: periodRows,
      extraColumns: periodColumns,
    };
    localStorage.setItem(
      "mediguard_inventory_snapshots",
      JSON.stringify(saved),
    );
  };
  const createInventoryPeriod = () => {
    const key = `${newPeriodYear}-${newPeriodMonth.padStart(2, "0")}`;
    const label = `Tháng ${Number(newPeriodMonth)}/${newPeriodYear}`;
    if (
      periods.some((period) => period.key === key) ||
      key === currentPeriod.key
    ) {
      setPeriodNotice("Kỳ tồn kho này đã tồn tại.");
      return;
    }
    const closedCurrentPeriod = { ...currentPeriod, status: "CLOSED" as const };
    savePeriodSnapshot(closedCurrentPeriod, rows, effectiveExtraColumns);
    const nextPeriod = { key, label, status: "DRAFT" as const };
    const nextRows = rows.map((row) => ({ ...row, custom: {} }));
    savePeriodSnapshot(nextPeriod, nextRows, []);
    const nextPeriods = [
      ...periods.filter((period) => period.key !== currentPeriod.key),
      closedCurrentPeriod,
      nextPeriod,
    ];
    setPeriods(nextPeriods);
    localStorage.setItem(
      "mediguard_inventory_periods",
      JSON.stringify(nextPeriods),
    );
    setCurrentPeriod(nextPeriod);
    localStorage.setItem("mediguard_active_period", nextPeriod.key);
    setRows(nextRows);
    setExtraColumns([]);
    setShowPeriodForm(false);
    setPeriodNotice("");
  };
  const getReplacementMatches = (row: Medicine) => {
    const parts = row.code.trim().split(".");
    const atc = row.code.trim().slice(0, 7).toUpperCase();
    const routeCode = parts.length >= 3 ? `${parts[1]}.${parts[2]}` : "";
    return replacementRows.filter((replacement) => {
      const replacementParts = replacement.code.trim().split(".");
      const replacementAtc = (replacement.atc || replacement.code.slice(0, 7)).slice(0, 7).toUpperCase();
      const replacementRoute = replacement.routeCode || (replacementParts.length >= 3 ? `${replacementParts[1]}.${replacementParts[2]}` : "");
      return replacementAtc === atc && replacementRoute === routeCode;
    });
  };

  const filtered = useMemo(
    () =>
      rows.filter((row) => {
        const searchValue =
          searchColumn === "code"
            ? row.code
            : searchColumn === "name"
              ? row.name
              : searchColumn === "price"
                ? row.price || ""
                : searchColumn === "expiry"
                  ? row.expiry
                  : searchColumn === "group"
                    ? row.group
                    : searchColumn === "condition"
                      ? row.condition || ""
                      : searchColumn === "stock"
                        ? row.stock
                        : searchColumn === "replacement"
                          ? getReplacementMatches(row).map((item) => item.code).join(" ")
                          : "";
        const matchesText = searchValue.toLowerCase().includes(query.toLowerCase());
        const matchesGroup =
          !groupFilter || (row.group || "Chưa phân nhóm") === groupFilter;
        const matchesPrefix =
          !prefixFilter ||
          (row.code.trim().slice(0, 7) || "Chưa có mã") === prefixFilter;
        const replacementSearch = replacementQuery.trim().toLowerCase();
        const matchesReplacement =
          !replacementSearch ||
          getReplacementMatches(row).some((replacement) =>
            `${replacement.code} ${replacement.atc} ${replacement.routeCode} ${replacement.name} ${replacement.routeName}`
              .toLowerCase()
              .includes(replacementSearch),
          );
        if (!matchesText || !matchesGroup || !matchesPrefix || !matchesReplacement)
          return false;
        if (!days) return true;
        const dayLimit = Number(days);
        if (!Number.isFinite(dayLimit) || dayLimit < 0 || !row.expiry)
          return false;
        const expiryDate = parseExpiryDate(row.expiry);
        if (!expiryDate) return false;
        const today = new Date();
        today.setHours(0, 0, 0, 0);
        const limit = new Date(today);
        limit.setDate(limit.getDate() + dayLimit);
        return expiryDate >= today && expiryDate <= limit;
      }),
    [rows, query, searchColumn, days, replacementQuery, replacementRows, groupFilter, prefixFilter],
  );
  const summary = useMemo(() => {
    const groups = new Map<string, number>();
    const prefixes = new Map<string, number>();
    filtered.forEach((row) => {
      groups.set(
        row.group || "Chưa phân nhóm",
        (groups.get(row.group || "Chưa phân nhóm") || 0) + 1,
      );
      const prefix = row.code.trim().slice(0, 7) || "Chưa có mã";
      prefixes.set(prefix, (prefixes.get(prefix) || 0) + 1);
    });
    const groupStats = [...groups.entries()]
      .sort((a, b) => b[1] - a[1])
      .map(([name, count]) => ({
        name,
        count,
        percent: filtered.length
          ? Math.round((count / filtered.length) * 100)
          : 0,
      }));
    const prefixStats = [...prefixes.entries()]
      .sort((a, b) => b[1] - a[1])
      .map(([code, count]) => ({
        code,
        count,
        percent: filtered.length
          ? Math.round((count / filtered.length) * 100)
          : 0,
      }));
    return {
      total: filtered.length,
      groupStats,
      prefixStats,
      withoutExpiry: filtered.filter((row) => !row.expiry).length,
    };
  }, [filtered]);
  const totalPages = Math.max(1, Math.ceil(filtered.length / pageSize));
  const visible = filtered.slice((page - 1) * pageSize, page * pageSize);
  const paginationItems: Array<number | "ellipsis"> =
    totalPages <= 7
      ? Array.from({ length: totalPages }, (_, index) => index + 1)
      : page <= 3
        ? [1, 2, 3, 4, "ellipsis", totalPages]
        : page >= totalPages - 2
          ? [
              1,
              "ellipsis",
              totalPages - 3,
              totalPages - 2,
              totalPages - 1,
              totalPages,
            ]
          : [1, "ellipsis", page - 1, page, page + 1, "ellipsis", totalPages];
  const tableWidth = Math.max(
    1800,
    (columns.length + effectiveExtraColumns.length + 2) * 180,
  );
  const removeColumn = (column: string) => setColumnToDelete(column);
  const confirmRemoveColumn = () => {
    if (!columnToDelete) return;
    const column = columnToDelete;
    setExtraColumns((current) => current.filter((item) => item !== column));
    setRows((current) =>
      current.map((row) => {
        const custom = { ...row.custom };
        delete custom[column];
        return { ...row, custom };
      }),
    );
    setColumnToDelete(null);
  };
  const addColumn = () => {
    const period = newColumnPeriod.trim();
    if (!period) {
      setColumnNotice(
        "Vui lòng nhập ngày/kỳ theo định dạng ngày/tháng, ví dụ 30/11.",
      );
      return;
    }
    const date = parseColumnDate(period);
    if (!date) {
      setColumnNotice(
        "Ngày/kỳ chưa đúng định dạng. Hãy nhập dạng ngày/tháng, ví dụ 30/11.",
      );
      return;
    }
    const value = `Tồn CLC ${newColumnType} ${period}`;
    if (extraColumns.includes(value)) {
      setColumnNotice(
        "Cột này đã tồn tại. Vui lòng chọn loại hoặc ngày/kỳ khác.",
      );
      return;
    }
    setExtraColumns(sortTrackingColumns([...extraColumns, value]));
    setRows((current) =>
      current.map((row) => ({
        ...row,
        custom: { ...row.custom, [value]: "" },
      })),
    );
    setNewColumnPeriod("");
    setColumnNotice("");
    setShowColumnForm(false);
  };
  const toggleRow = (id: number) =>
    setSelectedIds((current) =>
      current.includes(id)
        ? current.filter((item) => item !== id)
        : [...current, id],
    );
  const clearSelection = () => setSelectedIds([]);
  const exportXlsx = (data: Medicine[], filename: string) => {
    const headers = [
      "Mã thuốc",
      "Tên thuốc",
      "Đơn giá (VNĐ)",
      "Hạn dùng hiện tại",
      "Nhóm CLC",
      "Thực trạng",
      ...extraColumns,
    ];
    const rows = data.map((row) => [
      row.code,
      row.name,
      row.price,
      row.expiry,
      row.group,
      row.condition,
      ...extraColumns.map((column) => row.custom[column] || ""),
    ]);
    const worksheet = XLSX.utils.aoa_to_sheet([headers, ...rows]);
    const range = XLSX.utils.decode_range(worksheet["!ref"] || "A1");
    const headerStyle = {
      fill: { fgColor: { rgb: "0F766E" } },
      font: { bold: true, color: { rgb: "FFFFFF" }, sz: 11 },
      alignment: { horizontal: "center", vertical: "center", wrapText: true },
      border: { bottom: { style: "medium", color: { rgb: "0B4F4A" } } },
    };
    const bodyBorder = {
      top: { style: "thin", color: { rgb: "D9E2E8" } },
      bottom: { style: "thin", color: { rgb: "D9E2E8" } },
      left: { style: "thin", color: { rgb: "D9E2E8" } },
      right: { style: "thin", color: { rgb: "D9E2E8" } },
    };
    for (let column = range.s.c; column <= range.e.c; column += 1) {
      const cell = worksheet[XLSX.utils.encode_cell({ r: 0, c: column })];
      if (cell) cell.s = headerStyle;
    }
    for (let row = 1; row <= range.e.r; row += 1) {
      for (let column = range.s.c; column <= range.e.c; column += 1) {
        const address = XLSX.utils.encode_cell({ r: row, c: column });
        const cell = worksheet[address];
        if (cell) {
          cell.s = {
            font: { color: { rgb: "1F2937" }, sz: 10 },
            alignment: {
              vertical: "center",
              wrapText: column === 1 || column === 5,
            },
            border: bodyBorder,
            fill: { fgColor: { rgb: row % 2 ? "F8FAFC" : "FFFFFF" } },
          };
          if (column === 2) cell.s.alignment.horizontal = "right";
        }
      }
    }
    worksheet["!freeze"] = { xSplit: 0, ySplit: 1 };
    worksheet["!autofilter"] = { ref: XLSX.utils.encode_range(range) };
    worksheet["!rows"] = [{ hpt: 28 }, ...rows.map(() => ({ hpt: 22 }))];
    worksheet["!cols"] = [
      { wch: 24 },
      { wch: 42 },
      { wch: 16 },
      { wch: 20 },
      { wch: 18 },
      { wch: 30 },
      ...extraColumns.map(() => ({ wch: 18 })),
    ];
    const workbook = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(workbook, worksheet, "Danh sách thuốc");
    XLSX.writeFile(workbook, filename);
    setShowExportMenu(false);
  };
  const deleteSelected = () => {
    if (!selectedIds.length) return;
    setShowDeleteConfirm(true);
  };
  const confirmDeleteSelected = () => {
    void Promise.all(selectedIds.map((id) => fetch("/api/medicines", { method: "DELETE", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ id }) })));
    const nextRows = rows.filter((row) => !selectedIds.includes(row.id));
    setRows(nextRows);
    setPage((currentPage) =>
      Math.min(currentPage, Math.max(1, Math.ceil(nextRows.length / pageSize))),
    );
    if (dataLoaded)
      savePeriodSnapshot(currentPeriod, nextRows, effectiveExtraColumns);
    setSelectedIds([]);
    if (selectedRow && selectedIds.includes(selectedRow.id))
      setSelectedRow(null);
    setShowDeleteConfirm(false);
  };
  const save = (row: Medicine) => {
    if (
      row.code.trim() &&
      rows.some(
        (item) =>
          item.id !== row.id &&
          item.code.trim().toLowerCase() === row.code.trim().toLowerCase(),
      )
    ) {
      window.alert(`Mã thuốc "${row.code}" đã tồn tại. Vui lòng kiểm tra lại.`);
      return;
    }
    const medicinePayload = row as Medicine & { ingredient?: string; supplierId?: number | null };
    void fetch("/api/medicines", { method: rows.some((item) => item.id === row.id) ? "PUT" : "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ id: row.id, code: row.code, name: row.name, ingredient: medicinePayload.ingredient, supplier_id: medicinePayload.supplierId ?? null }) });
    const customColumns = Object.keys(row.custom);
    setExtraColumns((current) =>
      Array.from(new Set([...current, ...customColumns])),
    );
    setRows((current) =>
      current.some((item) => item.id === row.id)
        ? current.map((item) => (item.id === row.id ? row : item))
        : [...current, row],
    );
    setShowForm(false);
    setEditing(null);
  };
  const saveImported = (imported: Medicine[]) => {
    const existing = new Set(
      rows.map((item) => item.code.trim().toLowerCase()),
    );
    const unique = imported.filter(
      (item) =>
        item.code.trim() && !existing.has(item.code.trim().toLowerCase()),
    );
    const skipped = imported.length - unique.length;
    if (!unique.length) {
      window.alert("Không có dòng hợp lệ để lưu. Có thể mã thuốc đã tồn tại.");
      return;
    }
    unique.forEach((item) => { const medicineItem = item as Medicine & { ingredient?: string; supplierId?: number | null }; void fetch("/api/medicines", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ code: item.code, name: item.name, ingredient: medicineItem.ingredient, supplier_id: medicineItem.supplierId ?? null }) }); });
    setExtraColumns((current) =>
      Array.from(
        new Set([
          ...current,
          ...unique.flatMap((item) => Object.keys(item.custom)),
        ]),
      ),
    );
    setRows((current) => [
      ...current,
      ...unique.map((item, index) => ({
        ...item,
        id:
          Math.max(
            0,
            ...current.map((row) => row.id),
            ...unique.map((_, offset) => offset),
          ) +
          index +
          1,
      })),
    ]);
    if (skipped)
      window.alert(
        `Đã lưu ${unique.length} dòng. Bỏ qua ${skipped} dòng trùng mã thuốc.`,
      );
    setShowForm(false);
    setEditing(null);
  };

  if (activeTab === "lookup") {
    return (
      <div className="space-y-5">
        <ReplacementLookup rows={replacementRows} />
      </div>
    );
  }

  return (
    <div
      className="products-page-root flex h-[calc(100vh-100px)] min-h-0 flex-col gap-4 overflow-hidden"
      onClick={() => {
        setSelectedRow(null);
        setSelectedReplacement(null);
      }}
    >
      <section className="rounded-xl border border-blue-200 bg-white p-4 shadow-sm">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <CalendarDays size={21} className="text-blue-700" />
            <span className="text-sm text-slate-600">
              {currentPeriod.status === "CLOSED"
                ? "Đang xem kỳ:"
                : "Kỳ đang làm việc:"}
            </span>
            <strong className="text-xl text-blue-800">
              {currentPeriod.label}
            </strong>
          </div>
          <div className="flex items-center gap-2">
            <select
              aria-label="Xem kỳ cũ"
              value={currentPeriod.key}
              onChange={(event) => {
                const selectedKey = event.target.value;
                const snapshot = JSON.parse(
                  localStorage.getItem("mediguard_inventory_snapshots") || "{}",
                )[selectedKey];
                if (snapshot) {
                  localStorage.setItem("mediguard_active_period", selectedKey);
                  setCurrentPeriod({
                    ...snapshot.period,
                    status:
                      selectedKey === currentPeriod.key
                        ? snapshot.period.status
                        : "CLOSED",
                  });
                  setRows(snapshot.rows);
                  setExtraColumns(snapshot.extraColumns);
                }
              }}
              className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm"
            >
              <option value={currentPeriod.key}>{currentPeriod.label}</option>
              {periods
                .filter((period) => period.key !== currentPeriod.key)
                .map((period) => (
                  <option key={period.key} value={period.key}>
                    {period.label}
                  </option>
                ))}
            </select>
            <button
              type="button"
              onClick={() => setShowPeriodForm((value) => !value)}
              className="inline-flex items-center gap-2 rounded-lg bg-blue-700 px-4 py-2 text-sm font-bold text-white hover:bg-blue-800"
            >
              <Plus size={16} /> Tạo kỳ mới
            </button>
          </div>
        </div>
        <p className="mt-3 rounded-lg bg-blue-50 px-3 py-2 text-xs text-blue-800">
          Kỳ mới kế thừa thông tin thuốc cơ bản; cột tồn BV/NT sẽ được tạo riêng
          bằng nút <b>Thêm cột Tồn CLC</b>.
        </p>
        {showPeriodForm && (
          <div className="mt-4 rounded-xl border border-blue-200 bg-slate-50 p-4">
            <div className="grid gap-3 sm:grid-cols-[1fr_1fr_auto_auto] sm:items-end">
              <label className="text-xs font-bold text-slate-600">
                Năm
                <select
                  value={newPeriodYear}
                  onChange={(event) => setNewPeriodYear(event.target.value)}
                  className="mt-1 block w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm"
                >
                  <option>2026</option>
                  <option>2027</option>
                  <option>2028</option>
                </select>
              </label>
              <label className="text-xs font-bold text-slate-600">
                Tháng
                <select
                  value={newPeriodMonth}
                  onChange={(event) => setNewPeriodMonth(event.target.value)}
                  className="mt-1 block w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm"
                >
                  {Array.from({ length: 12 }, (_, index) => (
                    <option key={index + 1} value={index + 1}>
                      {index + 1}
                    </option>
                  ))}
                </select>
              </label>
              <button
                type="button"
                onClick={createInventoryPeriod}
                className="rounded-lg bg-blue-700 px-4 py-2 text-sm font-bold text-white"
              >
                Tạo kỳ
              </button>
              <button
                type="button"
                onClick={() => setShowPeriodForm(false)}
                className="rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-semibold text-slate-600"
              >
                Hủy
              </button>
            </div>
            {periodNotice && (
              <p className="mt-2 text-sm font-semibold text-red-600">
                {periodNotice}
              </p>
            )}
          </div>
        )}
      </section>
      <section className="flex items-center gap-2 overflow-x-auto rounded-xl border border-slate-200 bg-white p-3 shadow-sm">
        <div className="flex min-w-0 flex-1 flex-nowrap items-center gap-2">
          <div className="flex w-[230px] max-w-full shrink-0 items-center">
            <select
              value={searchColumn}
              onChange={(event) => {
                setSearchColumn(event.target.value);
                setPage(1);
              }}
              aria-label="Chọn cột tìm kiếm"
              className="mt-1 rounded-lg border px-3 py-2 font-normal"
            >
              <option value="code">Mã thuốc</option>
              <option value="name">Tên thuốc</option>
              <option value="price">Đơn giá (VNĐ)</option>
              <option value="expiry">Hạn dùng</option>
              <option value="group">Nhóm CLC</option>
              <option value="condition">Thực trạng</option>
              <option value="replacement">Thuốc thay thế</option>
              <option value="stock">Tồn kho</option>
            </select>
            <input
              value={query}
              onChange={(event) => {
                setQuery(event.target.value);
                setPage(1);
              }}
              placeholder="Nhập mã thuốc, tên thuốc..."
              aria-label="Tìm kiếm"
              className="mt-1 ml-2 block min-w-0 flex-1 rounded-lg border px-3 py-2 font-normal"
            />
          </div>
          <span
            aria-hidden="true"
            className="mx-2 block shrink-0 text-xl font-semibold leading-none text-slate-400"
          >|</span>
          <div className="w-[220px]">
            <input
              value={replacementQuery}
              onChange={(event) => {
                setReplacementQuery(event.target.value);
                setPage(1);
              }}
              placeholder="Tìm thuốc thay thế..."
              aria-label="Tìm thuốc thay thế"
              className="mt-1 block w-full rounded-lg border px-3 py-2 font-normal"
            />
          </div>
          <span
            aria-hidden="true"
            className="mx-1 block shrink-0 text-xl font-semibold leading-none text-slate-400"
          >|</span>
          <div className="w-[150px]" title="Nhập số ngày tính từ hôm nay. Ví dụ: nhập 30 để hiển thị thuốc có hạn dùng trong 30 ngày tiếp theo.">
            <input
              type="text"
              inputMode="numeric"
              value={days}
              onChange={(event) => {
                setDays(event.target.value.replace(/[^0-9]/g, ""));
                setPage(1);
              }}
              placeholder="Trong 30 ngày tới"
              aria-label="Nhập số ngày tính từ hôm nay để hiển thị thuốc có hạn dùng trong khoảng thời gian tiếp theo"
              className="mt-1 block w-full rounded-lg border px-3 py-2 font-normal"
            />
          </div>
          <button
            type="button"
            onClick={() => {
              setQuery("");
              setSearchColumn("code");
              setDays("");
              setReplacementQuery("");
              setGroupFilter(null);
              setPrefixFilter(null);
              setPage(1);
            }}
            className="whitespace-nowrap rounded-lg border border-slate-300 px-3 py-2 text-sm font-semibold text-slate-600 hover:bg-slate-50"
          >
            Reset filter
          </button>
          {(groupFilter || prefixFilter) && (
            <button
              type="button"
              onClick={() => {
                setGroupFilter(null);
                setPrefixFilter(null);
                setPage(1);
              }}
              className="whitespace-nowrap rounded-lg bg-teal-50 px-3 py-2 text-sm font-semibold text-teal-800 hover:bg-teal-100"
            >
              Hiển thị tất cả
            </button>
          )}
        </div>
        <span
          aria-hidden="true"
          className="mx-2 block shrink-0 text-xl font-semibold leading-none text-slate-400"
        >|</span>
        <div className="flex shrink-0 items-center gap-2">
          <button
            type="button"
            onClick={() => {
              setEditing(null);
              setShowForm(true);
            }}
            className="inline-flex items-center gap-1 rounded-lg bg-teal-800 px-3 py-2 text-sm font-semibold text-white hover:bg-teal-900"
          >
            <Plus size={16} /> Thêm thuốc
          </button>
          <div className="relative">
            <button
              type="button"
              onClick={() => setShowExportMenu((current) => !current)}
              className="inline-flex items-center gap-1 rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2 text-sm font-semibold text-emerald-800 hover:bg-emerald-100"
            >
              <Download size={16} /> Export
            </button>
            {showExportMenu && (
              <div className="absolute right-0 z-30 mt-2 w-56 overflow-hidden rounded-lg border border-slate-200 bg-white py-1 text-sm shadow-xl">
                <button
                  type="button"
                  onClick={() => exportXlsx(rows, "medicines-all.xlsx")}
                  className="block w-full px-4 py-2 text-left hover:bg-slate-50"
                >
                  Export all
                </button>
                <button
                  type="button"
                  onClick={() =>
                    exportXlsx(filtered, "medicines-filtered.xlsx")
                  }
                  className="block w-full px-4 py-2 text-left hover:bg-slate-50"
                >
                  Export data filter hiện tại
                </button>
              </div>
            )}
          </div>
          <button
            onClick={() => setShowColumnForm(!showColumnForm)}
            className="inline-flex items-center gap-2 rounded-lg border border-blue-200 bg-blue-50 px-4 py-2 text-sm font-semibold text-blue-800 hover:bg-blue-100"
          >
            <Columns3 size={16} /> Thêm cột Tồn CLC
          </button>
        </div>
      </section>
      <div className="relative min-h-0 flex-1" onClick={() => setSelectedRow(null)}>
        <section
          className={`${selectedRow ? "lg:mr-[400px] " : ""}flex h-full min-h-0 flex-col overflow-hidden rounded-xl border border-slate-300 bg-white shadow-sm`}
        >
          {selectedIds.length > 0 && (
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-300 p-4">
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={deleteSelected}
                  className="rounded-lg border border-red-200 px-3 py-2 text-sm font-semibold text-red-700"
                >
                  <Trash2 size={15} className="mr-1 inline" /> Xóa{" "}
                  {selectedIds.length} dòng đã chọn
                </button>
                <button
                  type="button"
                  onClick={clearSelection}
                  className="rounded-lg border px-3 py-2 text-sm font-semibold text-slate-600"
                >
                  Bỏ chọn
                </button>
              </div>
            </div>
          )}
          {showColumnForm && (
            <div className="border-b border-blue-100 bg-gradient-to-r from-blue-50 to-slate-50 p-5">
              <div className="mx-auto max-w-4xl rounded-2xl border border-blue-200 bg-white p-5 shadow-md">
                <div className="mb-4">
                  <p className="text-sm font-bold text-blue-900">
                    Thêm cột Tồn CLC
                  </p>
                  <p className="mt-1 text-xs text-slate-500">
                    Chọn loại tồn và nhập ngày/kỳ để tạo cột theo dõi mới.
                  </p>
                </div>
                <div className="grid gap-4 sm:grid-cols-[1fr_1.4fr_auto_auto] sm:items-end">
                  <label className="text-xs font-bold uppercase tracking-wide text-slate-600">
                    Loại tồn CLC
                    <select
                      value={newColumnType}
                      onChange={(event) => setNewColumnType(event.target.value)}
                      className="mt-2 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm"
                    >
                      <option value="BV">Tồn CLC BV</option>
                      <option value="NT">Tồn CLC NT</option>
                    </select>
                  </label>
                  <label className="text-xs font-bold uppercase tracking-wide text-slate-500">
                    Ngày / kỳ theo dõi
                    <input
                      autoFocus
                      value={newColumnPeriod}
                      onChange={(event) =>
                        setNewColumnPeriod(event.target.value)
                      }
                      onKeyDown={(event) =>
                        event.key === "Enter" && addColumn()
                      }
                      placeholder="Ví dụ: 10/11 hoặc 10/11/2026"
                      className="mt-2 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                    />
                  </label>
                  <button
                    onClick={addColumn}
                    className="rounded-lg bg-blue-700 px-4 py-2 text-sm font-semibold text-white shadow-sm hover:bg-blue-800"
                  >
                    Tạo cột
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setShowColumnForm(false);
                      setColumnNotice("");
                      setNewColumnPeriod("");
                    }}
                    className="rounded-lg border border-slate-300 px-4 py-2 text-sm font-semibold text-slate-600 hover:bg-slate-50"
                  >
                    Hủy
                  </button>
                </div>
              </div>
              {columnNotice && (
                <p className="mx-auto mt-2 max-w-3xl text-sm font-medium text-red-700">
                  {columnNotice}
                </p>
              )}
            </div>
          )}
          <div
            ref={tableScrollRef}
            onScroll={syncTableScroll}
            className="products-table-scroll max-h-[calc(100vh-365px)] min-h-0 overflow-auto"
            style={{ maxHeight: "calc(100vh - 365px)" }}
          >
            <table
              key={rows.map((row) => row.id).join(",")}
              className="w-full min-w-[1250px] border-collapse text-left text-sm"
            >
              <thead className="bg-blue-800">
                <tr>
                  {[
                    { name: "STT", removable: false },
                    ...columns.map((column) => ({
                      name: column,
                      removable: false,
                    })),
                    { name: "Thuốc thay thế", removable: false },
                    ...effectiveExtraColumns.map((column) => ({
                      name: column,
                      removable: true,
                    })),
                  ].map((column) => (
                    <th
                      className={`${column.name === "STT" ? "w-10 min-w-10 p-1 text-center" : "p-3"} whitespace-nowrap border border-blue-600 text-xs font-bold text-white`}
                      key={column.name}
                    >
                      {column.name !== "STT" && <span>{column.name}</span>}
                      {column.name === "STT" ? (
                        <input
                          type="checkbox"
                          checked={
                            visible.length > 0 &&
                            visible.every((row) => selectedIds.includes(row.id))
                          }
                          onChange={() =>
                            setSelectedIds(
                              visible.every((row) =>
                                selectedIds.includes(row.id),
                              )
                                ? selectedIds.filter(
                                    (id) =>
                                      !visible.some((row) => row.id === id),
                                  )
                                : Array.from(
                                    new Set([
                                      ...selectedIds,
                                      ...visible.map((row) => row.id),
                                    ]),
                                  ),
                            )
                          }
                          className="ml-2 h-4 w-4 align-middle"
                        />
                      ) : null}
                      {column.removable && (
                        <button
                          type="button"
                          title="Xóa cột"
                          onClick={() => removeColumn(column.name)}
                          className="ml-2 rounded px-1 text-blue-100 hover:bg-blue-700"
                        >
                          ×
                        </button>
                      )}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {visible.map((row, index) => (
                  <tr
                    className={`even:bg-slate-50 hover:bg-blue-50 ${selectedRow?.id === row.id ? "product-selected-row" : ""}`}
                    key={row.id}
                    onClick={(event) => {
                      event.stopPropagation();
                      setSelectedRow(row);
                      setDetailTab("info");
                    }}
                  >
                    <td className="expiry-serial-cell w-10 min-w-10 border border-slate-300 p-1 text-center">
                      <span className="serial-number">
                        {(page - 1) * pageSize + index + 1}
                      </span>
                      <input
                        type="checkbox"
                        checked={selectedIds.includes(row.id)}
                        onChange={() => toggleRow(row.id)}
                        onClick={(event) => event.stopPropagation()}
                        className="h-4 w-4"
                      />
                    </td>
                    <td className="border border-slate-300 p-3 font-bold text-blue-700">
                      {row.code}
                    </td>
                    <td className="w-[320px] min-w-[320px] max-w-[320px] border border-slate-300 p-3 font-medium">
                      <div
                        className="whitespace-normal break-words leading-6"
                        title={row.name}
                      >
                        {row.name}
                      </div>
                    </td>
                    <td className="border border-slate-300 p-3 text-right">
                      {row.price || "—"}
                    </td>
                    <td className="border border-slate-300 p-3">
                      {row.expiry || "—"}
                    </td>
                    <td className="min-w-[150px] border border-slate-300 p-3">
                      {row.group}
                    </td>
                    <td className="w-[200px] min-w-[200px] max-w-[200px] border border-slate-300 p-3">
                      <div
                        className="line-clamp-2 break-words leading-6"
                        title={row.condition}
                      >
                        {row.condition || "—"}
                      </div>
                    </td>
                    <td className="min-w-[220px] border border-slate-300 p-3">
                      {(() => {
                        const matches = getReplacementMatches(row);
                        if (!matches.length) return <span className="text-slate-400">Không có</span>;
                        return (
                          <div className="flex flex-wrap items-center gap-1">
                            <button
                              type="button"
                              onClick={(event) => {
                                event.stopPropagation();
                                setSelectedRow(row);
                                setDetailTab("info");
                                setSelectedReplacement(matches[0]);
                              }}
                              className="font-semibold text-blue-700 hover:underline"
                            >
                              {matches[0].code}
                            </button>
                            {matches.length > 1 && (
                              <button
                                type="button"
                                onClick={(event) => {
                                  event.stopPropagation();
                                  setSelectedRow(row);
                                  setDetailTab("info");
                                  setSelectedReplacement(matches[0]);
                                }}
                                className="rounded bg-blue-50 px-1.5 py-0.5 text-[11px] font-semibold text-blue-700"
                              >
                                +{matches.length - 1} mã khác
                              </button>
                            )}
                          </div>
                        );
                      })()}
                    </td>
                    {effectiveExtraColumns.map((column) => (
                      <td className="border border-slate-300 p-3" key={column}>
                        {row.custom[column] || "—"}
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <div
            ref={topScrollRef}
            onScroll={syncTopScroll}
            className="sticky bottom-0 z-10 overflow-x-auto border-y border-slate-300 bg-white px-1 py-1 shadow-sm"
          >
            <div className="h-2" style={{ minWidth: `${tableWidth}px` }} />
          </div>
          <div className="sticky bottom-0 z-20 flex items-center justify-between border-t border-slate-300 bg-white p-3 text-sm text-slate-500 shadow-[0_-2px_6px_rgba(15,23,42,0.08)]">
            <div className="flex items-center gap-3">
              <span>
                Hiển thị {filtered.length ? (page - 1) * pageSize + 1 : 0}–
                {Math.min(page * pageSize, filtered.length)} trong{" "}
                {filtered.length}
              </span>
              <label className="flex items-center gap-2">
                Số dòng
                <select
                  value={pageSize}
                  onChange={(event) => {
                    setPageSize(Number(event.target.value));
                    setPage(1);
                  }}
                  className="rounded border border-slate-300 bg-white px-2 py-1"
                >
                  <option value={15}>15</option>
                  <option value={25}>25</option>
                  <option value={50}>50</option>
                  <option value={100}>100</option>
                </select>
              </label>
            </div>
            <div className="flex flex-wrap items-center justify-end gap-2">
              <button
                aria-label="Về đầu"
                disabled={page === 1}
                onClick={() => setPage(1)}
                className="rounded border px-3 py-1 disabled:opacity-40"
              >
                {"<<"}
              </button>
              <button
                aria-label="Trang trước"
                disabled={page === 1}
                onClick={() => setPage(page - 1)}
                className="rounded border px-3 py-1 disabled:opacity-40"
              >
                {"<"}
              </button>
              {paginationItems.map((item, index) =>
                item === "ellipsis" ? (
                  <span
                    key={`ellipsis-${index}`}
                    className="px-1 text-slate-400"
                  >
                    ...
                  </span>
                ) : (
                  <button
                    key={item}
                    aria-label={`Trang ${item}`}
                    aria-current={page === item ? "page" : undefined}
                    onClick={() => setPage(item)}
                    className={`rounded border px-3 py-1 ${page === item ? "border-blue-700 bg-blue-700 font-semibold text-white" : "bg-white hover:bg-blue-50"}`}
                  >
                    {item}
                  </button>
                ),
              )}
              <button
                aria-label="Trang sau"
                disabled={page === totalPages}
                onClick={() => setPage(page + 1)}
                className="rounded border px-3 py-1 disabled:opacity-40"
              >
                {">"}
              </button>
              <button
                aria-label="Về cuối"
                disabled={page === totalPages}
                onClick={() => setPage(totalPages)}
                className="rounded border px-3 py-1 disabled:opacity-40"
              >
                {">>"}
              </button>
            </div>
          </div>
        </section>
        {selectedRow && (
          <aside
            onClick={(event) => event.stopPropagation()}
            className="absolute inset-y-0 right-0 w-[380px] max-w-[38%] overflow-y-auto rounded-xl border border-slate-300 bg-white p-5 shadow-xl"
          >
            {selectedRow ? (
              <>
                <div className="mb-5 flex items-start justify-between border-b border-slate-200 pb-5">
                  <div className="flex items-center gap-3">
                    <div className="flex h-12 w-12 items-center justify-center rounded-xl bg-teal-50 text-teal-700">
                      <PillIcon size={25} />
                    </div>
                    <div>
                      <p className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
                        Chi tiết thuốc
                      </p>
                      <h2 className="mt-1 text-base font-bold text-slate-900">
                        {selectedRow.code}
                      </h2>
                    </div>
                  </div>
                  <button
                    type="button"
                    aria-label="Đóng"
                    onClick={() => setSelectedRow(null)}
                    className="rounded-lg p-2 text-slate-500 hover:bg-slate-100"
                  >
                    <X size={18} />
                  </button>
                </div>
                <div className="mb-4 flex border-b">
                  <button
                    type="button"
                    onClick={() => setDetailTab("info")}
                    className={`border-b-2 px-3 py-2 text-sm font-semibold ${detailTab === "info" ? "border-blue-700 text-blue-700" : "border-transparent text-slate-500"}`}
                  >
                    Thông tin
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setDetailTab("edit");
                      setEditing(selectedRow);
                    }}
                    className={`border-b-2 px-3 py-2 text-sm font-semibold ${detailTab === "edit" ? "border-blue-700 text-blue-700" : "border-transparent text-slate-500"}`}
                  >
                    Edit
                  </button>
                </div>
                {detailTab === "info" ? (
                  <div className="grid gap-3 text-sm">
                    <div className="rounded-xl border border-slate-200 bg-slate-50 p-3">
                      <p className="text-[11px] font-bold uppercase tracking-wide text-slate-500">
                        Tên thuốc
                      </p>
                      <p className="mt-1 leading-5 text-slate-800">
                        {selectedRow.name}
                      </p>
                    </div>
                    <div className="grid grid-cols-2 gap-3">
                      <div className="rounded-xl border border-slate-200 p-3">
                        <p className="text-[11px] font-bold uppercase text-slate-500">
                          Đơn giá
                        </p>
                        <p className="mt-1 font-semibold text-slate-800">
                          {selectedRow.price || "—"}
                        </p>
                      </div>
                      <div
                        className={`rounded-xl border p-3 ${expiryTone(selectedRow.expiry)}`}
                      >
                        <p className="text-[11px] font-bold uppercase">
                          Hạn dùng
                        </p>
                        <p className="mt-1 font-semibold">
                          {selectedRow.expiry || "—"}
                        </p>
                      </div>
                    </div>
                    <div className="grid grid-cols-2 gap-3">
                      <div className="rounded-xl border border-slate-200 p-3">
                        <p className="text-[11px] font-bold uppercase text-slate-500">
                          Nhóm CLC
                        </p>
                        <p className="mt-1 font-semibold text-slate-800">
                          {selectedRow.group}
                        </p>
                      </div>
                      <div className="rounded-xl border border-orange-200 bg-orange-50 p-3">
                        <p className="text-[11px] font-bold uppercase text-orange-700">
                          Thực trạng
                        </p>
                        <p className="mt-1 text-orange-900">
                          {selectedRow.condition || "—"}
                        </p>
                      </div>
                    </div>
                    <div className="rounded-xl border border-blue-300 bg-blue-50 p-3">
                      <p className="text-[11px] font-bold uppercase tracking-wide text-blue-800">
                        Tồn CLC theo kỳ
                      </p>
                      <div className="mt-2 grid grid-cols-2 gap-2">
                        {Object.entries(selectedRow.custom).map(
                          ([label, value]) => (
                            <div
                              className="rounded-lg border border-slate-200 bg-white p-2"
                              key={label}
                            >
                              <p className="text-[11px] font-semibold text-blue-800">
                                {label}
                              </p>
                              <p className="mt-1 text-sm font-bold text-slate-900">
                                {value || "—"}
                              </p>
                            </div>
                          ),
                        )}
                      </div>
                    </div>
                  </div>
                ) : (
                  <InlineForm
                    row={selectedRow}
                    onSave={(updated) => {
                      save(updated);
                      setSelectedRow(updated);
                      setDetailTab("info");
                    }}
                  />
                )}
              </>
            ) : (
              <p className="text-sm text-slate-500">
                Chọn một dòng để xem thông tin.
              </p>
            )}
          </aside>
        )}
        {selectedReplacement && (
          <aside
            onClick={(event) => event.stopPropagation()}
            className="absolute inset-y-0 right-0 z-30 w-[380px] max-w-[38%] overflow-y-auto rounded-xl border border-blue-200 bg-white p-5 shadow-xl"
          >
            <div className="mb-5 flex items-start justify-between border-b border-slate-200 pb-4">
              <div>
                <p className="text-[11px] font-bold uppercase tracking-wider text-blue-700">
                  Chi tiết thuốc thay thế
                </p>
                <h2 className="mt-1 text-base font-bold text-slate-900">
                  {selectedReplacement.code}
                </h2>
              </div>
              <button
                type="button"
                aria-label="Đóng chi tiết thuốc thay thế"
                onClick={() => setSelectedReplacement(null)}
                className="rounded-lg p-2 text-slate-500 hover:bg-slate-100"
              >
                <X size={18} />
              </button>
            </div>
            {selectedRow && getReplacementMatches(selectedRow).length > 1 && (
              <div className="mb-4 rounded-xl border border-blue-200 bg-blue-50 p-3">
                <p className="text-[11px] font-bold uppercase tracking-wide text-blue-800">
                  Tất cả mã có thể thay thế ({getReplacementMatches(selectedRow).length})
                </p>
                <div className="mt-2 grid gap-1">
                  {getReplacementMatches(selectedRow).map((replacement) => (
                    <button
                      type="button"
                      key={replacement.id}
                      onClick={() => setSelectedReplacement(replacement)}
                      className={`rounded px-2 py-1.5 text-left text-xs font-semibold ${selectedReplacement.id === replacement.id ? "bg-blue-700 text-white" : "bg-white text-blue-700 hover:bg-blue-100"}`}
                    >
                      {replacement.code}
                    </button>
                  ))}
                </div>
              </div>
            )}
            <div className="grid gap-3 text-sm">
              <div className="rounded-xl border border-blue-200 bg-blue-50 p-3">
                <p className="text-[11px] font-bold uppercase tracking-wide text-blue-800">Mã thuốc</p>
                <p className="mt-1 break-all font-semibold text-blue-900">{selectedReplacement.code}</p>
              </div>
              <div className="rounded-xl border border-slate-200 bg-slate-50 p-3">
                <p className="text-[11px] font-bold uppercase tracking-wide text-slate-500">Tên hoạt chất</p>
                <p className="mt-1 leading-5 text-slate-800">{selectedReplacement.name || "—"}</p>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div className="rounded-xl border border-slate-200 p-3">
                  <p className="text-[11px] font-bold uppercase text-slate-500">Mã ATC</p>
                  <p className="mt-1 font-semibold text-slate-800">{selectedReplacement.atc || "—"}</p>
                </div>
                <div className="rounded-xl border border-slate-200 p-3">
                  <p className="text-[11px] font-bold uppercase text-slate-500">Mã đường dùng</p>
                  <p className="mt-1 font-semibold text-slate-800">{selectedReplacement.routeCode || "—"}</p>
                </div>
              </div>
              <div className="rounded-xl border border-slate-200 bg-slate-50 p-3">
                <p className="text-[11px] font-bold uppercase tracking-wide text-slate-500">Đường dùng</p>
                <p className="mt-1 font-semibold text-slate-800">{selectedReplacement.routeName || "—"}</p>
              </div>
            </div>
          </aside>
        )}
      </div>
      {columnToDelete && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4"
          role="dialog"
          aria-modal="true"
        >
          <div className="w-full max-w-md rounded-2xl bg-white p-6 shadow-2xl">
            <div className="flex items-start gap-3">
              <div className="flex h-10 w-10 items-center justify-center rounded-full bg-red-100 text-red-700">
                <Trash2 size={18} />
              </div>
              <div>
                <h2 className="text-lg font-bold text-slate-900">
                  Xóa cột theo dõi?
                </h2>
                <p className="mt-2 text-sm leading-6 text-slate-600">
                  Bạn có chắc chắn muốn xóa cột{" "}
                  <b className="text-slate-900">{columnToDelete}</b> không?
                </p>
              </div>
            </div>
            <div className="mt-6 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setColumnToDelete(null)}
                className="rounded-lg border border-slate-300 px-4 py-2 text-sm font-semibold text-slate-600"
              >
                Hủy
              </button>
              <button
                type="button"
                onClick={confirmRemoveColumn}
                className="rounded-lg bg-red-600 px-4 py-2 text-sm font-semibold text-white hover:bg-red-700"
              >
                Xóa cột
              </button>
            </div>
          </div>
        </div>
      )}
      {showDeleteConfirm && (
        <div
          className="fixed inset-0 z-[60] flex items-center justify-center bg-slate-900/50 p-4"
          role="dialog"
          aria-modal="true"
        >
          <div className="w-full max-w-md rounded-2xl bg-white p-6 shadow-2xl">
            <div className="flex items-start gap-3">
              <div className="flex h-10 w-10 items-center justify-center rounded-full bg-red-100 text-red-700">
                <Trash2 size={18} />
              </div>
              <div>
                <h2 className="text-lg font-bold text-slate-900">
                  Xác nhận xóa
                </h2>
                <p className="mt-2 text-sm leading-6 text-slate-600">
                  Bạn có chắc chắn muốn xóa{" "}
                  <b className="text-slate-900">
                    {selectedIds.length} dòng đã chọn
                  </b>{" "}
                  không? Hành động này không thể hoàn tác.
                </p>
              </div>
            </div>
            <div className="mt-6 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setShowDeleteConfirm(false)}
                className="rounded-lg border border-slate-300 px-4 py-2 text-sm font-semibold text-slate-600"
              >
                Hủy
              </button>
              <button
                type="button"
                onClick={confirmDeleteSelected}
                className="rounded-lg bg-red-600 px-4 py-2 text-sm font-semibold text-white hover:bg-red-700"
              >
                Xóa {selectedIds.length} dòng
              </button>
            </div>
          </div>
        </div>
      )}
      {showForm && (
        <Form
          row={editing}
          nextId={Math.max(0, ...rows.map((item) => item.id)) + 1}
          onSave={save}
          onImportRows={saveImported}
          existingCodes={rows.map((item) => item.code)}
          onClose={() => setShowForm(false)}
        />
      )}
    </div>
  );
}

export default function Products() {
  return (
    <Suspense fallback={<div className="p-6 text-sm text-slate-500">Đang tải dữ liệu thuốc…</div>}>
      <ProductsContent />
    </Suspense>
  );
}

function PageTabs({
  activeTab,
  onChange,
}: {
  activeTab: "expiry" | "lookup";
  onChange: (tab: "expiry" | "lookup") => void;
}) {
  return (
    <div className="products-page-tabs flex gap-1 border-b border-slate-200">
      <button
        type="button"
        onClick={() => onChange("expiry")}
        className={`inline-flex items-center gap-2 rounded-t-lg border px-4 py-3 text-sm font-bold transition ${activeTab === "expiry" ? "border-teal-700 bg-teal-700 text-white" : "border-transparent bg-white text-slate-600 hover:bg-slate-50"}`}
      >
        <PillIcon size={16} /> Quản lý thuốc cận hạn
      </button>
      <button
        type="button"
        onClick={() => onChange("lookup")}
        className={`inline-flex items-center gap-2 rounded-t-lg border px-4 py-3 text-sm font-bold transition ${activeTab === "lookup" ? "border-teal-700 bg-teal-700 text-white" : "border-transparent bg-white text-slate-600 hover:bg-slate-50"}`}
      >
        <Search size={16} /> D/s thuốc thay thế
      </button>
    </div>
  );
}

function ReplacementLookup({ rows }: { rows: ReplacementMedicine[] }) {
  const [catalog, setCatalog] = useState(rows);
  const [showReplacementForm, setShowReplacementForm] = useState(false);
  const [importReview, setImportReview] = useState<{
    valid: ReplacementImportRow[];
    invalid: ReplacementImportRow[];
  } | null>(null);
  const replacementFileRef = useRef<HTMLInputElement>(null);
  const tableAreaRef = useRef<HTMLDivElement>(null);
  const [code, setCode] = useState("");
  const [searchedCode, setSearchedCode] = useState("");
  const [searchColumn, setSearchColumn] = useState<"code" | "atc" | "routeCode" | "name" | "routeName">("code");
  const [page, setPage] = useState(1);
  const [selected, setSelected] = useState<ReplacementMedicine | null>(null);
  const [selectedIds, setSelectedIds] = useState<number[]>([]);
  const [pendingDeleteIds, setPendingDeleteIds] = useState<number[]>([]);
  const [showReplacementExport, setShowReplacementExport] = useState(false);
  const [pageSize, setPageSize] = useState(20);
  useEffect(() => {
    if (rows.length) setCatalog(rows);
  }, [rows]);
  const displayRows = useMemo(() => {
    const query = searchedCode.trim().toLowerCase();
    if (!query) return catalog;
    return catalog.filter((row) =>
      String(row[searchColumn]).toLowerCase().includes(query),
    );
  }, [catalog, searchColumn, searchedCode]);
  const totalPages = Math.max(1, Math.ceil(displayRows.length / pageSize));
  const visibleRows = displayRows.slice((page - 1) * pageSize, page * pageSize);
  const saveEdit = (row: ReplacementMedicine) => {
    void fetch("/api/replacement-medicines", { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ id: row.id, code: row.code, atc_code: row.atc, route_code: row.routeCode, name: row.name, route_name: row.routeName }) });
    setCatalog((current) =>
      current.map((item) => (item.id === row.id ? row : item)),
    );
    setSelected(row);
  };
  const paginationItems: Array<number | "ellipsis"> =
    totalPages <= 7
      ? Array.from({ length: totalPages }, (_, index) => index + 1)
      : page <= 3
        ? [1, 2, 3, 4, "ellipsis", totalPages]
        : page >= totalPages - 2
          ? [
              1,
              "ellipsis",
              totalPages - 3,
              totalPages - 2,
              totalPages - 1,
              totalPages,
            ]
          : [1, "ellipsis", page - 1, page, page + 1, "ellipsis", totalPages];
  const visibleIds = visibleRows.map((row) => row.id);
  const allVisibleSelected =
    visibleIds.length > 0 && visibleIds.every((id) => selectedIds.includes(id));
  const toggleSelected = (id: number) =>
    setSelectedIds((current) =>
      current.includes(id)
        ? current.filter((item) => item !== id)
        : [...current, id],
    );
  const toggleAllVisible = () =>
    setSelectedIds((current) =>
      allVisibleSelected
        ? current.filter((id) => !visibleIds.includes(id))
        : Array.from(new Set([...current, ...visibleIds])),
    );
  const deleteSelected = () => {
    if (selectedIds.length) setPendingDeleteIds(selectedIds);
  };
  const exportReplacement = (data: ReplacementMedicine[], filename: string) => {
    const worksheet = XLSX.utils.aoa_to_sheet([
      ["Mã thuốc", "Mã ATC", "Mã đường dùng", "Tên hoạt chất", "Đường dùng"],
      ...data.map((row) => [
        row.code,
        row.atc,
        row.routeCode,
        row.name,
        row.routeName,
      ]),
    ]);
    const workbook = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(workbook, worksheet, "Danh mục thay thế");
    XLSX.writeFile(workbook, filename);
    setShowReplacementExport(false);
  };
  const downloadReplacementTemplate = () => {
    const worksheet = XLSX.utils.aoa_to_sheet([
      ["Mã thuốc", "Mã ATC", "Mã đường dùng", "Tên hoạt chất", "Đường dùng"],
      ["M05BB03.1.01.FOS001", "M05BB03", "1.01", "Tên hoạt chất mẫu", "Uống"],
    ]);
    const headerStyle = {
      fill: { fgColor: { rgb: "0F766E" } },
      font: { bold: true, color: { rgb: "FFFFFF" }, sz: 11 },
      alignment: { horizontal: "center", vertical: "center", wrapText: true },
      border: { bottom: { style: "medium", color: { rgb: "0B4F4A" } } },
    };
    const bodyStyle = {
      font: { color: { rgb: "183451" }, sz: 10 },
      alignment: { vertical: "center", wrapText: true },
      border: {
        top: { style: "thin", color: { rgb: "D9E2E8" } },
        bottom: { style: "thin", color: { rgb: "D9E2E8" } },
        left: { style: "thin", color: { rgb: "D9E2E8" } },
        right: { style: "thin", color: { rgb: "D9E2E8" } },
      },
    };
    ["A1", "B1", "C1", "D1", "E1"].forEach((cell) => {
      worksheet[cell].s = headerStyle;
    });
    ["A2", "B2", "C2", "D2", "E2"].forEach((cell) => {
      worksheet[cell].s = bodyStyle;
    });
    worksheet["!cols"] = [
      { wch: 28 },
      { wch: 16 },
      { wch: 18 },
      { wch: 48 },
      { wch: 18 },
    ];
    worksheet["!rows"] = [{ hpt: 30 }, { hpt: 24 }];
    worksheet["!autofilter"] = { ref: "A1:E2" };
    worksheet["!freeze"] = { xSplit: 0, ySplit: 1 };
    const workbook = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(workbook, worksheet, "Danh mục thay thế");
    XLSX.writeFile(workbook, "mau-danh-muc-thuoc-thay-the.xlsx");
  };
  const importReplacementFile = async (file: File) => {
    const workbook = XLSX.read(await file.arrayBuffer(), { type: "array" });
    const sheet = workbook.Sheets[workbook.SheetNames[0]];
    const data = XLSX.utils.sheet_to_json<(string | number)[]>(sheet, {
      header: 1,
      defval: "",
    });
    const existingCodes = new Set(catalog.map((row) => row.code.toLowerCase()));
    const fileCodes = new Set<string>();
    const reviewed = data
      .slice(1)
      .map((values, index) => {
        const row = {
          id: Date.now() + index,
          code: String(values[0] || "").trim(),
          atc: String(values[1] || "").trim(),
          routeCode: String(values[2] || "").trim(),
          name: String(values[3] || "").trim(),
          routeName: String(values[4] || "").trim(),
          issues: [] as string[],
        };
        if (!row.code) row.issues.push("Thiếu mã thuốc");
        if (row.code && existingCodes.has(row.code.toLowerCase()))
          row.issues.push("Trùng mã với dữ liệu hiện có");
        if (row.code && fileCodes.has(row.code.toLowerCase()))
          row.issues.push("Trùng mã trong file");
        if (row.code) fileCodes.add(row.code.toLowerCase());
        if (row.atc && row.atc.length !== 7)
          row.issues.push("Mã ATC phải có 7 ký tự");
        if (row.routeCode && !/^\d\.\d{2}$/.test(row.routeCode))
          row.issues.push("Mã đường dùng phải dạng 1.01");
        return row;
      })
      .filter((row) => row.code || row.issues.length);
    setImportReview({
      valid: reviewed.filter((row) => !row.issues.length),
      invalid: reviewed.filter((row) => row.issues.length),
    });
  };
  const confirmDeleteSelected = () => {
    void Promise.all(pendingDeleteIds.map((id) => fetch("/api/replacement-medicines", { method: "DELETE", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ id }) })));
    setCatalog((current) =>
      current.filter((row) => !pendingDeleteIds.includes(row.id)),
    );
    setSelectedIds([]);
    if (selected && pendingDeleteIds.includes(selected.id)) setSelected(null);
    setPendingDeleteIds([]);
  };
  useEffect(() => {
    if (!selected) return;
    const scrollArea =
      tableAreaRef.current?.querySelector<HTMLElement>(".overflow-x-auto");
    if (scrollArea) scrollArea.scrollLeft = 0;
    const handleOutsideClick = (event: MouseEvent) => {
      const target = event.target as Node;
      if (
        !tableAreaRef.current?.contains(target) &&
        !(target as Element).closest("aside")
      )
        setSelected(null);
    };
    document.addEventListener("mousedown", handleOutsideClick);
    return () => document.removeEventListener("mousedown", handleOutsideClick);
  }, [selected]);

  return (
    <section className="replacement-lookup-page">
      <div className="replacement-table-frame relative overflow-hidden rounded-lg border border-slate-300 bg-white">
        <div className="replacement-table-toolbar relative z-40 flex flex-wrap items-center justify-between gap-2 border-b border-slate-300 bg-slate-50 px-4 py-3 font-bold text-slate-700">
          <div className="flex min-w-0 items-center gap-2">
            <select
              value={searchColumn}
              onChange={(event) => {
                setSearchColumn(event.target.value as typeof searchColumn);
                setSearchedCode("");
                setPage(1);
              }}
              className="rounded border border-slate-300 bg-white px-3 py-2 text-xs font-semibold text-slate-700"
              aria-label="Chọn cột tìm kiếm"
            >
              <option value="code">Mã thuốc</option>
              <option value="atc">Mã ATC</option>
              <option value="routeCode">Mã đường dùng</option>
              <option value="name">Tên hoạt chất</option>
              <option value="routeName">Đường dùng</option>
            </select>
            <input
              value={searchedCode}
              onChange={(event) => {
                setSearchedCode(event.target.value);
                setPage(1);
              }}
              placeholder="Nhập nội dung cần tìm..."
              className="w-72 rounded border border-slate-300 bg-white px-3 py-2 text-xs font-normal text-slate-700 outline-none focus:border-teal-600"
              aria-label="Tìm kiếm dữ liệu"
            />
          </div>
          <div className="flex items-center gap-2">
            {selectedIds.length > 0 && (
              <div className="flex items-center gap-2 rounded-lg bg-white p-1">
                <span className="px-2 text-xs font-semibold text-slate-500">
                  Đã chọn {selectedIds.length}
                </span>
                <button
                  type="button"
                  onClick={deleteSelected}
                  className="rounded border border-red-200 px-3 py-1.5 text-xs font-bold text-red-700"
                >
                  <Trash2 size={13} className="mr-1 inline" />
                  Xóa
                </button>
                <button
                  type="button"
                  onClick={() => setSelectedIds([])}
                  className="rounded border px-3 py-1.5 text-xs font-bold text-slate-600"
                >
                  Bỏ chọn
                </button>
              </div>
            )}
            <button
              type="button"
              onClick={() => setShowReplacementForm(true)}
              className="inline-flex items-center gap-2 rounded border border-teal-200 bg-teal-50 px-3 py-2 text-xs font-bold text-teal-800"
            >
              <Plus size={14} /> Thêm thuốc
            </button>
            <div className="relative">
              <button
                type="button"
                onClick={() => setShowReplacementExport((value) => !value)}
                className="inline-flex items-center gap-2 rounded border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs font-bold text-emerald-800"
              >
                <Download size={14} /> Export
              </button>
              {showReplacementExport && (
                <div className="absolute right-0 z-50 mt-2 w-56 overflow-hidden rounded-lg border border-slate-200 bg-white py-1 text-sm font-normal shadow-xl">
                  <button
                    type="button"
                    onClick={() =>
                      exportReplacement(catalog, "danh-muc-thay-the-all.xlsx")
                    }
                    className="block w-full px-4 py-2 text-left hover:bg-slate-50"
                  >
                    Export all
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      exportReplacement(
                        displayRows,
                        "danh-muc-thay-the-filtered.xlsx",
                      )
                    }
                    className="block w-full px-4 py-2 text-left hover:bg-slate-50"
                  >
                    Export theo filter hiện tại
                  </button>
                </div>
              )}
            </div>
          </div>
        </div>
        {displayRows.length ? (
          <div
            ref={tableAreaRef}
            className={`${selected ? "replacement-layout" : ""} ${selectedIds.length > 0 ? "replacement-has-selection" : ""}`}
          >
            <div
              className={
                selected
                  ? "overflow-hidden"
                  : "replacement-table-scroll overflow-auto"
              }
            >
              <div className="replacement-table-data">
                <table
                  style={{ minWidth: 0, width: "100%", tableLayout: "fixed" }}
                  className={`replacement-table replacement-table-responsive ${selected ? "replacement-table-compact" : ""}`}
                >
                  <thead>
                    <tr>
                      <th className="check-col">
                        <input
                          type="checkbox"
                          checked={allVisibleSelected}
                          onChange={toggleAllVisible}
                          aria-label="Chọn tất cả"
                        />
                      </th>
                      <th>Mã thuốc</th>
                      <th>Mã ATC</th>
                      <th>Mã đường dùng</th>
                      <th>Tên hoạt chất</th>
                      <th>Đường dùng</th>
                    </tr>
                  </thead>
                  <tbody>
                    {visibleRows.map((row, index) => (
                      <tr
                        key={row.id}
                        onClick={() => setSelected(row)}
                        className={selected?.id === row.id ? "selected" : ""}
                      >
                        <td className="check-col replacement-serial-cell">
                          <span className="serial-number">
                            {(page - 1) * pageSize + index + 1}
                          </span>
                          <input
                            type="checkbox"
                            checked={selectedIds.includes(row.id)}
                            onChange={() => toggleSelected(row.id)}
                            onClick={(event) => event.stopPropagation()}
                            aria-label={`Chọn ${row.code}`}
                          />
                        </td>
                        <td className="code-cell">{row.code}</td>
                        <td>{row.atc}</td>
                        <td>{row.routeCode}</td>
                        <td>{row.name || "—"}</td>
                        <td>{row.routeName || "—"}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <div className="replacement-footer sticky bottom-0 z-20 bg-white shadow-[0_-2px_6px_rgba(15,23,42,0.08)]">
                <div className="replacement-footer-left">
                  <span>
                    Hiển thị{" "}
                    {displayRows.length ? (page - 1) * pageSize + 1 : 0}–
                    {Math.min(page * pageSize, displayRows.length)} trong{" "}
                    {displayRows.length} dòng
                  </span>
                  <label>
                    Số dòng{" "}
                    <select
                      value={pageSize}
                      onChange={(event) => {
                        setPageSize(Number(event.target.value));
                        setPage(1);
                      }}
                    >
                      <option value={20}>20</option>
                      <option value={50}>50</option>
                      <option value={100}>100</option>
                    </select>
                  </label>
                </div>
                <div className="replacement-pagination">
                  <button
                    type="button"
                    disabled={page === 1}
                    onClick={() => setPage(1)}
                  >
                    «
                  </button>
                  <button
                    type="button"
                    disabled={page === 1}
                    onClick={() => setPage((value) => value - 1)}
                  >
                    ‹
                  </button>
                  {paginationItems.map((item, index) =>
                    item === "ellipsis" ? (
                      <span key={`ellipsis-${index}`}>…</span>
                    ) : (
                      <button
                        type="button"
                        key={item}
                        onClick={() => setPage(item)}
                        className={page === item ? "current-page" : ""}
                      >
                        {item}
                      </button>
                    ),
                  )}
                  <button
                    type="button"
                    disabled={page === totalPages}
                    onClick={() => setPage((value) => value + 1)}
                  >
                    ›
                  </button>
                  <button
                    type="button"
                    disabled={page === totalPages}
                    onClick={() => setPage(totalPages)}
                  >
                    »
                  </button>
                </div>
              </div>
            </div>
            {selected && (
              <ReplacementDetail
                row={selected}
                onClose={() => setSelected(null)}
                onSave={saveEdit}
              />
            )}
          </div>
        ) : (
          <div className="px-4 py-8 text-center text-sm text-slate-500">
            Chưa tìm thấy thuốc phù hợp. Hãy kiểm tra mã hoạt chất và mã đường
            dùng.
          </div>
        )}
        {pendingDeleteIds.length > 0 && (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/35 p-4">
            <div className="w-full max-w-md rounded-xl bg-white p-6 text-center shadow-2xl">
              <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-red-100 text-2xl text-red-600">
                !
              </div>
              <h3 className="mt-4 text-lg font-bold text-slate-800">
                Xác nhận xóa dữ liệu
              </h3>
              <p className="mt-2 text-sm text-slate-500">
                Bạn có chắc muốn xóa {pendingDeleteIds.length} dòng đã chọn
                không? Dữ liệu sẽ bị loại khỏi danh sách hiện tại.
              </p>
              <div className="mt-5 flex justify-center gap-3">
                <button
                  type="button"
                  onClick={() => setPendingDeleteIds([])}
                  className="rounded-lg border border-slate-300 px-5 py-2 font-semibold text-slate-600"
                >
                  Hủy
                </button>
                <button
                  type="button"
                  onClick={confirmDeleteSelected}
                  className="rounded-lg bg-red-600 px-5 py-2 font-bold text-white hover:bg-red-700"
                >
                  Xác nhận xóa
                </button>
              </div>
            </div>
          </div>
        )}
      </div>
      <input
        ref={replacementFileRef}
        type="file"
        accept=".xlsx,.xls"
        className="hidden"
        onChange={(event) => {
          const file = event.target.files?.[0];
          if (file) void importReplacementFile(file);
          event.currentTarget.value = "";
        }}
      />
      {showReplacementForm && (
        <ReplacementCreateForm
          nextId={Math.max(0, ...catalog.map((row) => row.id)) + 1}
          onClose={() => setShowReplacementForm(false)}
          onSave={(row) => {
            setCatalog((current) => [...current, row]);
            setShowReplacementForm(false);
            setPage(1);
          }}
          onDownloadTemplate={downloadReplacementTemplate}
          onImport={() => replacementFileRef.current?.click()}
          importReview={importReview}
          onCloseReview={() => setImportReview(null)}
          onConfirmImport={() => {
            if (!importReview) return;
            setCatalog((current) => [
              ...current,
              ...importReview.valid.map(({ issues, ...row }) => row),
            ]);
            setImportReview(null);
            setPage(1);
          }}
        />
      )}
    </section>
  );
}

function ReplacementDetail({
  row,
  onClose,
  onSave,
}: {
  row: ReplacementMedicine;
  onClose: () => void;
  onSave: (row: ReplacementMedicine) => void;
}) {
  const [tab, setTab] = useState<"info" | "edit">("info");
  const [draft, setDraft] = useState(row);
  const field = (key: keyof ReplacementMedicine, label: string) => (
    <label className="mt-3 block text-xs font-semibold text-slate-600">
      {label}
      <input
        value={String(draft[key])}
        onChange={(event) => setDraft({ ...draft, [key]: event.target.value })}
        className="mt-1 w-full rounded border p-2 text-sm font-normal"
      />
    </label>
  );
  return (
    <aside className="absolute right-0 top-0 z-10 h-full w-[340px] overflow-y-auto border-l border-slate-200 bg-white p-4 shadow-xl">
      <div className="flex items-start justify-between border-b pb-3">
        <div>
          <p className="text-xs font-bold uppercase text-slate-500">
            Chi tiết danh mục
          </p>
          <h3 className="mt-1 font-bold text-teal-800">{row.code}</h3>
        </div>
        <button
          type="button"
          onClick={onClose}
          className="text-xl text-slate-400"
        >
          ×
        </button>
      </div>
      <div className="mt-3 flex border-b">
        <button
          type="button"
          onClick={() => setTab("info")}
          className={`border-b-2 px-3 py-2 text-sm font-bold ${tab === "info" ? "border-teal-700 text-teal-700" : "border-transparent text-slate-500"}`}
        >
          Thông tin
        </button>
        <button
          type="button"
          onClick={() => setTab("edit")}
          className={`border-b-2 px-3 py-2 text-sm font-bold ${tab === "edit" ? "border-teal-700 text-teal-700" : "border-transparent text-slate-500"}`}
        >
          Edit
        </button>
      </div>
      {tab === "info" ? (
        <>
          <div className="grid grid-cols-[120px_1fr] gap-3 py-4 text-sm">
            <span className="text-slate-500">Mã thuốc</span>
            <b>{row.code}</b>
            <span className="text-slate-500">Mã ATC</span>
            <b>{row.atc}</b>
            <span className="text-slate-500">Mã đường dùng</span>
            <b>{row.routeCode}</b>
            <span className="text-slate-500">Tên hoạt chất</span>
            <b>{row.name || "—"}</b>
            <span className="text-slate-500">Đường dùng</span>
            <b>{row.routeName || "—"}</b>
          </div>
          <button
            type="button"
            onClick={() => setTab("edit")}
            className="w-full rounded-lg bg-teal-700 px-4 py-2 font-bold text-white"
          >
            Chỉnh sửa
          </button>
        </>
      ) : (
        <div>
          {field("code", "Mã thuốc")}
          {field("atc", "Mã ATC")}
          {field("routeCode", "Mã đường dùng")}
          {field("name", "Tên hoạt chất")}
          {field("routeName", "Đường dùng")}
          <button
            type="button"
            onClick={() => {
              onSave(draft);
              setTab("info");
            }}
            className="mt-5 w-full rounded-lg bg-teal-700 px-4 py-2 font-bold text-white"
          >
            Lưu thay đổi
          </button>
        </div>
      )}
    </aside>
  );
}

function ReplacementCreateForm({
  nextId,
  onClose,
  onSave,
  onDownloadTemplate,
  onImport,
  importReview,
  onCloseReview,
  onConfirmImport,
}: {
  nextId: number;
  onClose: () => void;
  onSave: (row: ReplacementMedicine) => void;
  onDownloadTemplate: () => void;
  onImport: () => void;
  importReview: {
    valid: ReplacementImportRow[];
    invalid: ReplacementImportRow[];
  } | null;
  onCloseReview: () => void;
  onConfirmImport: () => void;
}) {
  const [draft, setDraft] = useState<ReplacementMedicine>({
    id: nextId,
    code: "",
    atc: "",
    routeCode: "",
    name: "",
    routeName: "",
  });
  const field = (
    key: keyof ReplacementMedicine,
    label: string,
    placeholder: string,
  ) => (
    <label className="text-sm font-semibold text-slate-700">
      {label}
      <input
        value={String(draft[key])}
        placeholder={placeholder}
        onChange={(event) => {
          const value = event.target.value;
          if (key === "code") {
            const parts = value.trim().split(".");
            setDraft({
              ...draft,
              code: value,
              atc: value.trim().slice(0, 7),
              routeCode: parts.length >= 3 ? `${parts[1]}.${parts[2]}` : "",
            });
          } else setDraft({ ...draft, [key]: value });
        }}
        className="mt-1 w-full rounded-lg border p-2.5 font-normal"
      />
    </label>
  );
  return (
    <div className="fixed inset-0 z-[100] flex items-start justify-center overflow-y-auto bg-slate-900/35 p-4">
      <div
        className={`mt-4 max-h-[calc(100vh-2rem)] w-full overflow-y-auto ${importReview ? "max-w-5xl" : "max-w-2xl"} rounded-xl bg-white p-6 shadow-2xl`}
      >
        <div className="flex items-center justify-between border-b pb-3">
          <div>
            <h3 className="text-xl font-bold text-slate-800">Thêm thuốc mới</h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="text-xl text-slate-400"
          >
            ×
          </button>
        </div>
        <div className="mt-5 grid gap-4 md:grid-cols-2">
          {field("code", "Mã thuốc", "Ví dụ: M05BB03.1.01.FOS001")}
          {field("atc", "Mã ATC", "Ví dụ: M05BB03")}
          {field("routeCode", "Mã đường dùng", "Ví dụ: 1.01")}
          {field("name", "Tên hoạt chất", "Nhập tên hoạt chất")}
          {field("routeName", "Đường dùng", "Ví dụ: Uống")}
        </div>
        {importReview && (
          <ReplacementImportReview
            review={importReview}
            onClose={onCloseReview}
            onConfirm={onConfirmImport}
            inline
          />
        )}
        <div className="mt-6 flex flex-wrap items-center justify-between gap-2 border-t pt-4">
          <div className="flex gap-2">
            <button
              type="button"
              onClick={onDownloadTemplate}
              className="inline-flex items-center gap-2 rounded-lg border border-blue-200 bg-blue-50 px-3 py-2 text-sm font-bold text-blue-800"
            >
              <Download size={15} /> File mẫu
            </button>
            <button
              type="button"
              onClick={onImport}
              className="inline-flex items-center gap-2 rounded-lg border border-violet-200 bg-violet-50 px-3 py-2 text-sm font-bold text-violet-800"
            >
              <Upload size={15} /> Import file
            </button>
          </div>
          <div className="flex gap-2">
            <button
              type="button"
              onClick={onClose}
              className="rounded-lg border px-5 py-2.5 font-semibold text-slate-600"
            >
              Hủy
            </button>
            <button
              type="button"
              disabled={!draft.code.trim()}
              onClick={() => onSave(draft)}
              className="rounded-lg bg-teal-700 px-5 py-2.5 font-bold text-white disabled:cursor-not-allowed disabled:opacity-50"
            >
              Lưu thuốc
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}

function ReplacementImportReview({
  review,
  onClose,
  onConfirm,
  inline = false,
}: {
  review: { valid: ReplacementImportRow[]; invalid: ReplacementImportRow[] };
  onClose: () => void;
  onConfirm: () => void;
  inline?: boolean;
}) {
  return (
    <div
      className={
        inline
          ? "mt-5 rounded-xl border border-slate-200 bg-slate-50 p-4"
          : "fixed inset-0 z-[60] flex items-center justify-center bg-slate-900/40 p-4"
      }
    >
      <div
        className={
          inline
            ? "w-full"
            : "w-full max-w-5xl rounded-xl bg-white p-6 shadow-2xl"
        }
      >
        <div className="flex items-center justify-between border-b pb-3">
          <div>
            <p className="text-xs font-bold uppercase tracking-wide text-slate-500">
              Kiểm tra dữ liệu import
            </p>
            <h3 className="mt-1 text-xl font-bold text-slate-800">
              Danh sách xem trước
            </h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="text-xl text-slate-400"
          >
            ×
          </button>
        </div>
        <div className="mt-4 grid gap-3 sm:grid-cols-2">
          <div className="rounded-lg bg-emerald-50 p-3 text-sm font-bold text-emerald-800">
            ✓ Hợp lệ: {review.valid.length} dòng
          </div>
          <div className="rounded-lg bg-red-50 p-3 text-sm font-bold text-red-800">
            ! Không hợp lệ/trùng: {review.invalid.length} dòng
          </div>
        </div>
        <div className="mt-4 max-h-[420px] overflow-auto rounded-lg border bg-white">
          <table className="w-full text-left text-xs">
            <thead className="sticky top-0 bg-slate-100 text-slate-600">
              <tr>
                <th className="p-3">Mã thuốc</th>
                <th className="p-3">Mã ATC</th>
                <th className="p-3">Mã đường dùng</th>
                <th className="p-3">Tên hoạt chất</th>
                <th className="p-3">Trạng thái</th>
              </tr>
            </thead>
            <tbody>
              {[...review.valid, ...review.invalid].map((row) => (
                <tr key={row.id} className="border-t">
                  <td className="p-3 font-bold">{row.code || "—"}</td>
                  <td className="p-3">{row.atc || "—"}</td>
                  <td className="p-3">{row.routeCode || "—"}</td>
                  <td className="p-3">{row.name || "—"}</td>
                  <td className="p-3">
                    {row.issues.length ? (
                      <span className="font-semibold text-red-700">
                        {row.issues.join("; ")}
                      </span>
                    ) : (
                      <span className="font-semibold text-emerald-700">
                        Hợp lệ
                      </span>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <div className="mt-5 flex justify-end gap-2">
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg border px-5 py-2 font-semibold text-slate-600"
          >
            Hủy import
          </button>
          <button
            type="button"
            disabled={!review.valid.length}
            onClick={onConfirm}
            className="rounded-lg bg-teal-700 px-5 py-2 font-bold text-white disabled:opacity-50"
          >
            Import {review.valid.length} dòng hợp lệ
          </button>
        </div>
      </div>
    </div>
  );
}

function ReplacementEditForm({
  row,
  onClose,
  onSave,
}: {
  row: ReplacementMedicine;
  onClose: () => void;
  onSave: (row: ReplacementMedicine) => void;
}) {
  const [draft, setDraft] = useState(row);
  const field = (key: keyof ReplacementMedicine, label: string) => (
    <label className="text-sm font-semibold text-slate-700">
      {label}
      <input
        value={String(draft[key])}
        onChange={(event) => setDraft({ ...draft, [key]: event.target.value })}
        className="mt-1 w-full rounded border p-2 font-normal"
      />
    </label>
  );
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/30 p-4">
      <div className="w-full max-w-2xl rounded-xl bg-white p-5 shadow-2xl">
        <div className="flex items-center justify-between border-b pb-3">
          <h3 className="text-lg font-bold text-slate-800">
            Chỉnh sửa danh mục thuốc thay thế
          </h3>
          <button
            type="button"
            onClick={onClose}
            className="text-xl text-slate-400"
          >
            ×
          </button>
        </div>
        <div className="mt-4 grid gap-4 md:grid-cols-2">
          {field("code", "Mã thuốc")}
          {field("atc", "Mã ATC")}
          {field("routeCode", "Mã đường dùng")}
          {field("name", "Tên hoạt chất")}
          {field("routeName", "Đường dùng")}
        </div>
        <div className="mt-5 flex justify-end gap-2">
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg border px-4 py-2"
          >
            Hủy
          </button>
          <button
            type="button"
            onClick={() => onSave(draft)}
            className="rounded-lg bg-teal-700 px-4 py-2 font-bold text-white"
          >
            Lưu
          </button>
        </div>
      </div>
    </div>
  );
}

function SummaryCard({
  label,
  value,
  note,
  tone,
}: {
  label: string;
  value: string;
  note: string;
  tone: "blue" | "teal" | "orange" | "red";
}) {
  const colors = {
    blue: "border-blue-300 bg-blue-100/80 text-blue-950 before:bg-blue-600",
    teal: "border-teal-300 bg-teal-100/80 text-teal-950 before:bg-teal-600",
    orange:
      "border-orange-300 bg-orange-100/80 text-orange-950 before:bg-orange-600",
    red: "border-red-300 bg-red-100/80 text-red-950 before:bg-red-600",
  };
  return (
    <div
      className={`font-sans relative overflow-hidden rounded-xl border p-4 shadow-sm before:absolute before:inset-x-0 before:top-0 before:h-1 ${colors[tone]}`}
    >
      <p className="text-xs font-bold uppercase leading-4 tracking-wide">
        {label}
      </p>
      <p className="mt-2 text-3xl font-extrabold leading-9 tracking-tight">
        {value}
      </p>
      <p
        className="mt-1 truncate text-xs font-medium leading-4 opacity-80"
        title={note}
      >
        {note}
      </p>
    </div>
  );
}
function GroupSummaryCard({
  groups,
  selected,
  onSelect,
}: {
  groups: Array<{ name: string; count: number; percent: number }>;
  selected: string | null;
  onSelect: (value: string) => void;
}) {
  return (
    <div className="relative overflow-hidden rounded-xl border border-teal-300 bg-teal-100/80 p-4 font-sans text-teal-950 shadow-sm before:absolute before:inset-x-0 before:top-0 before:h-1 before:bg-teal-600">
      <p className="text-xs font-bold uppercase leading-4 tracking-wide">
        Số nhóm CLC
      </p>
      <div className="mt-2 space-y-1.5">
        {groups.length ? (
          groups.map((group) => (
            <button
              type="button"
              className={`grid w-full grid-cols-[1fr_auto_auto] items-center gap-2 rounded px-1 text-left text-sm font-medium leading-5 hover:bg-teal-200 ${selected === group.name ? "bg-teal-300" : ""}`}
              onClick={() =>
                onSelect(selected === group.name ? "" : group.name)
              }
              key={group.name}
            >
              <span className="truncate" title={group.name}>
                {group.name}
              </span>
              <b className="font-extrabold">{group.count}</b>
              <span className="w-10 text-right text-xs font-bold leading-4">
                {group.percent}%
              </span>
            </button>
          ))
        ) : (
          <p className="text-2xl font-bold">0</p>
        )}
      </div>
    </div>
  );
}
function CodePrefixSummary({
  prefixes,
  selected,
  onSelect,
}: {
  prefixes: Array<{ code: string; count: number; percent: number }>;
  selected: string | null;
  onSelect: (value: string) => void;
}) {
  return (
    <div className="relative overflow-hidden rounded-xl border border-orange-300 bg-orange-100/80 p-4 font-sans text-orange-950 shadow-sm before:absolute before:inset-x-0 before:top-0 before:h-1 before:bg-orange-600">
      <p className="text-xs font-bold uppercase leading-4 tracking-wide">
        Mã thuốc theo 7 ký tự đầu
      </p>
      <div className="mt-2 max-h-28 space-y-1.5 overflow-y-auto">
        {prefixes.length ? (
          prefixes.map((prefix) => (
            <button
              type="button"
              className={`block w-full rounded px-1 text-left hover:bg-orange-200 ${selected === prefix.code ? "bg-orange-300" : ""}`}
              onClick={() =>
                onSelect(selected === prefix.code ? "" : prefix.code)
              }
              key={prefix.code}
            >
              <div className="grid grid-cols-[1fr_auto_auto] items-center gap-2 text-xs font-bold leading-4">
                <span title={prefix.code}>{prefix.code}</span>
                <b>{prefix.count}</b>
                <span className="w-10 text-right">{prefix.percent}%</span>
              </div>
              <div className="mt-1 h-1.5 overflow-hidden rounded-full bg-orange-200">
                <div
                  className="h-full rounded-full bg-orange-600"
                  style={{ width: `${prefix.percent}%` }}
                />
              </div>
            </button>
          ))
        ) : (
          <p className="text-2xl font-bold">0</p>
        )}
      </div>
    </div>
  );
}
function parseColumnDate(value: string) {
  const match = value
    .trim()
    .match(/^(\d{1,2})[\\/-](\d{1,2})(?:[\\/-](\d{4}))?$/);
  if (!match) return null;
  const day = Number(match[1]);
  const month = Number(match[2]);
  const year = Number(match[3] || 2000);
  const date = new Date(year, month - 1, day);
  return date.getDate() === day && date.getMonth() === month - 1 ? date : null;
}
function parseExpiryDate(value: string) {
  const trimmed = value.trim();
  const match =
    trimmed.match(/^(\d{4})-(\d{1,2})-(\d{1,2})$/) ||
    trimmed.match(/^(\d{1,2})[\\/-](\d{1,2})[\\/-](\d{4})$/);
  if (!match) return null;
  const year = match[1].length === 4 ? Number(match[1]) : Number(match[3]);
  const month = match[1].length === 4 ? Number(match[2]) : Number(match[2]);
  const day = match[1].length === 4 ? Number(match[3]) : Number(match[1]);
  const date = new Date(year, month - 1, day);
  return date.getFullYear() === year &&
    date.getMonth() === month - 1 &&
    date.getDate() === day
    ? date
    : null;
}
function sortTrackingColumns(values: string[]) {
  return [...values].sort((a, b) => {
    const aMatch = a.match(/(\d{1,2}[\\/-]\d{1,2}(?:[\\/-]\d{4})?)$/);
    const bMatch = b.match(/(\d{1,2}[\\/-]\d{1,2}(?:[\\/-]\d{4})?)$/);
    const aDate = aMatch ? parseColumnDate(aMatch[1]) : null;
    const bDate = bMatch ? parseColumnDate(bMatch[1]) : null;
    if (!aDate || !bDate) return 0;
    return aDate.getTime() - bDate.getTime();
  });
}
function expiryTone(value: string) {
  if (!value) return "border-slate-200 bg-slate-50 text-slate-700";
  const parts = value.includes("-")
    ? value.split("-").map(Number)
    : value.split("/").map(Number).reverse();
  const date = new Date(parts[0], parts[1] - 1, parts[2]);
  const days = Math.ceil(
    (date.getTime() - new Date().setHours(0, 0, 0, 0)) / 86400000,
  );
  if (days <= 30) return "border-red-300 bg-red-50 text-red-800";
  if (days <= 90) return "border-orange-300 bg-orange-50 text-orange-800";
  return "border-emerald-300 bg-emerald-50 text-emerald-800";
}
function addDays(value: string, days: number) {
  const [day, month, year] = value.split("/").map(Number);
  const date = new Date(year, month - 1, day);
  date.setDate(date.getDate() + days);
  return `${String(date.getDate()).padStart(2, "0")}/${String(date.getMonth() + 1).padStart(2, "0")}/${date.getFullYear()}`;
}
function InlineForm({
  row,
  onSave,
}: {
  row: Medicine;
  onSave: (row: Medicine) => void;
}) {
  const [draft, setDraft] = useState(row);
  const set = (
    key: "name" | "price" | "expiry" | "group" | "condition",
    value: string,
  ) => setDraft((current) => ({ ...current, [key]: value }));
  const setCustom = (key: string, value: string) =>
    setDraft((current) => ({
      ...current,
      custom: { ...current.custom, [key]: value },
    }));
  return (
    <div className="grid grid-cols-2 gap-3 text-sm">
      {[
        ["Tên thuốc", "name"],
        ["Đơn giá", "price"],
        ["Hạn dùng", "expiry"],
        ["Nhóm CLC", "group"],
        ["Thực trạng", "condition"],
      ].map(([label, key]) => (
        <label style={key === "name" ? { gridColumn: "span 2 / span 2" } : undefined} className={key === "name" ? "col-span-2 block font-semibold text-slate-700" : "block font-semibold text-slate-700"} key={key}>
          {label}
          {key === "name" ? (
            <textarea
              value={String(draft[key as keyof Medicine] || "")}
              onChange={(event) => set(key as "name", event.target.value)}
              rows={3}
              className="mt-1 w-full resize-none rounded-lg border border-slate-300 p-2 font-normal leading-5"
            />
          ) : (
            <input
              value={String(draft[key as keyof Medicine] || "")}
              onChange={(event) => set(key as "name", event.target.value)}
              className="mt-1 w-full rounded-lg border border-slate-300 p-2 font-normal"
            />
          )}
        </label>
      ))}
      <div style={{ gridColumn: "span 2 / span 2" }} className="col-span-2 rounded-xl border border-blue-300 bg-blue-50 p-3">
        <p className="mb-3 text-[11px] font-bold uppercase tracking-wide text-blue-800">
          Tồn CLC theo kỳ
        </p>
        <div className="grid grid-cols-2 gap-2">
          {Object.entries(draft.custom).map(([label, value]) => (
            <label
              className="rounded-lg border border-slate-200 bg-white p-2 font-normal text-slate-700"
              key={label}
            >
              {label}
              <input
                value={value}
                onChange={(event) => setCustom(label, event.target.value)}
                className="mt-1 w-full rounded border border-slate-200 p-1.5 font-semibold text-slate-900"
              />
            </label>
          ))}
        </div>
      </div>
      <button
        type="button"
        onClick={() => onSave(draft)}
        style={{ gridColumn: "span 2 / span 2", justifySelf: "center" }}
        className="col-span-2 justify-self-center rounded-lg bg-teal-800 px-4 py-2 font-semibold text-white"
      >
        Lưu thay đổi
      </button>
    </div>
  );
}

function downloadMedicineTemplate() {
  const headers = [
    "Mã thuốc",
    "Tên thuốc",
    "Đơn giá (VNĐ)",
    "Hạn dùng hiện tại",
    "Nhóm CLC",
    "Thực trạng",
    "Tồn CLC BV 30/11",
    "Tồn CLC NT 30/11",
  ];
  const rows = [
    [
      "B02BC07.2.10.MDH001",
      "Tên thuốc mẫu",
      "100000",
      "01-12-2026",
      "Cận hạn",
      "Hàng date từ 3 - 6 tháng",
      "10",
      "5",
    ],
  ];
  const note = [
    ["HƯỚNG DẪN NHẬP DỮ LIỆU"],
    ["Hạn dùng: nhập dạng ddmmyyyy (ví dụ 01122026) hoặc dd-MM-yyyy."],
    ["Cột Tồn CLC: đặt tên theo mẫu Tồn CLC BV 30/11 hoặc Tồn CLC NT 30/11."],
  ];
  const worksheet = XLSX.utils.aoa_to_sheet([
    ...note,
    [],
    ["DỮ LIỆU THUỐC"],
    headers,
    ...rows,
  ]);
  worksheet["!merges"] = [
    { s: { r: 0, c: 0 }, e: { r: 0, c: headers.length - 1 } },
    { s: { r: 4, c: 0 }, e: { r: 4, c: headers.length - 1 } },
  ];
  worksheet["!cols"] = headers.map((_, index) => ({
    wch: index === 1 ? 34 : index === 5 ? 28 : 18,
  }));
  const titleStyle = {
    fill: { fgColor: { rgb: "0F766E" } },
    font: { bold: true, color: { rgb: "FFFFFF" }, sz: 14 },
    alignment: { horizontal: "center", vertical: "center" },
  };
  const sectionStyle = {
    fill: { fgColor: { rgb: "DBEAFE" } },
    font: { bold: true, color: { rgb: "1E3A8A" } },
  };
  const headerStyle = {
    fill: { fgColor: { rgb: "0F766E" } },
    font: { bold: true, color: { rgb: "FFFFFF" } },
    alignment: { horizontal: "center", vertical: "center", wrapText: true },
  };
  worksheet["A1"].s = titleStyle;
  worksheet["A5"].s = sectionStyle;
  headers.forEach((_, index) => {
    const cell = worksheet[XLSX.utils.encode_cell({ r: 5, c: index })];
    if (cell) cell.s = headerStyle;
  });
  const workbook = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(workbook, worksheet, "Mẫu nhập thuốc");
  XLSX.writeFile(workbook, "mau-nhap-thuoc.xlsx");
}

function Form({
  row,
  nextId,
  onSave,
  onImportRows,
  existingCodes,
  onClose,
}: {
  row: Medicine | null;
  nextId: number;
  onSave: (row: Medicine) => void;
  onImportRows: (rows: Medicine[]) => void;
  existingCodes: string[];
  onClose: () => void;
}) {
  const [draft, setDraft] = useState<Medicine>(
    row || {
      id: nextId,
      code: "",
      name: "",
      price: "",
      expiry: "",
      group: "Cận hạn",
      condition: "",
      stock: "0",
      custom: {},
    },
  );
  const [hasClcStock, setHasClcStock] = useState(
    Boolean(row && Object.keys(row.custom).length),
  );
  const [columnType, setColumnType] = useState("BV");
  const [columnPeriod, setColumnPeriod] = useState("");
  const [columnValue, setColumnValue] = useState("");
  const [importPreview, setImportPreview] = useState<
    Array<{ row: Medicine; error: string }>
  >([]);
  const importRef = useRef<HTMLInputElement>(null);
  const datePickerRef = useRef<HTMLInputElement>(null);
  const set = (
    key: "code" | "name" | "price" | "expiry" | "group" | "condition" | "stock",
    value: string,
  ) => setDraft((current) => ({ ...current, [key]: value }));
  const setCustom = (key: string, value: string) =>
    setDraft((current) => ({
      ...current,
      custom: { ...current.custom, [key]: value },
    }));
  const addCustomColumn = () => {
    const period = columnPeriod.trim();
    if (!parseColumnDate(period)) return;
    const name = `Tồn CLC ${columnType} ${period}`;
    setDraft((current) => ({
      ...current,
      custom: { ...current.custom, [name]: columnValue },
    }));
    setColumnPeriod("");
    setColumnValue("");
  };
  const openDatePicker = () => {
    const picker = datePickerRef.current;
    if (!picker) return;
    picker.value = toDateInputValue(draft.expiry);
    picker.showPicker?.();
  };
  const save = () =>
    onSave({
      ...draft,
      expiry: normalizeDateInput(draft.expiry),
      custom: hasClcStock ? draft.custom : {},
    });
  const importFile = async (file: File) => {
    const buffer = await file.arrayBuffer();
    const workbook = XLSX.read(buffer, { type: "array" });
    const sheet = workbook.Sheets[workbook.SheetNames[0]];
    const matrix = XLSX.utils.sheet_to_json<unknown[]>(sheet, {
      header: 1,
      defval: "",
    });
    const headerIndex = matrix.findIndex((line) =>
      line.some((cell) => String(cell).trim() === "Mã thuốc"),
    );
    if (headerIndex < 0 || !matrix[headerIndex + 1]) {
      window.alert("Không tìm thấy dòng tiêu đề dữ liệu trong file XLSX.");
      return;
    }
    const headers = matrix[headerIndex].map((cell) => String(cell).trim());
    const existingCodeSet = new Set(
      existingCodes.map((code) => code.trim().toLowerCase()).filter(Boolean),
    );
    const seenCodes = new Set<string>();
    const imported = matrix
      .slice(headerIndex + 1)
      .filter((line) => line.some((cell) => String(cell).trim() !== ""))
      .map((line, index) => {
        const values = Object.fromEntries(
          headers.map((header, column) => [header, line[column] ?? ""]),
        );
        const custom: Record<string, string> = {};
        Object.entries(values).forEach(([key, value]) => {
          if (key.startsWith("Tồn CLC")) custom[key] = String(value ?? "");
        });
        const medicine: Medicine = {
          id: nextId + index,
          code: String(values["Mã thuốc"] || "").trim(),
          name: String(values["Tên thuốc"] || "").trim(),
          price: String(values["Đơn giá (VNĐ)"] || ""),
          expiry: normalizeDateInput(String(values["Hạn dùng hiện tại"] || "")),
          group: String(values["Nhóm CLC"] || "Cận hạn"),
          condition: String(values["Thực trạng"] || ""),
          stock: "0",
          custom,
        };
        let error = "";
        if (!medicine.code) error = "Thiếu mã thuốc";
        else if (existingCodeSet.has(medicine.code.toLowerCase()))
          error = "Mã đã tồn tại";
        else if (seenCodes.has(medicine.code.toLowerCase()))
          error = "Trùng mã trong file";
        seenCodes.add(medicine.code.toLowerCase());
        return { row: medicine, error };
      });
    setImportPreview(imported);
  };
  const previewColumns = Array.from(
    new Set(importPreview.flatMap((item) => Object.keys(item.row.custom))),
  );
  return (
    <div className="fixed inset-0 z-20 flex items-center justify-center bg-slate-900/40 p-4">
      <div className="w-full max-w-4xl rounded-xl bg-white p-6 shadow-xl">
        <div className="mb-4 flex items-center justify-between">
          <div className="flex items-center gap-3">
            <h2 className="text-lg font-bold">
              {row ? "Sửa thuốc" : "Thêm thuốc"}
            </h2>
            {!row && (
              <div className="flex gap-2">
                <input
                  ref={importRef}
                  type="file"
                  accept=".xlsx"
                  className="hidden"
                  onChange={(event) => {
                    const file = event.target.files?.[0];
                    if (file) void importFile(file);
                    event.currentTarget.value = "";
                  }}
                />
                <button
                  type="button"
                  onClick={() => importRef.current?.click()}
                  className="inline-flex items-center gap-1 rounded border border-blue-200 bg-blue-50 px-2 py-1 text-xs font-semibold text-blue-800"
                >
                  <Upload size={14} /> Import file
                </button>
                <button
                  type="button"
                  onClick={downloadMedicineTemplate}
                  className="inline-flex items-center gap-1 rounded border border-emerald-200 bg-emerald-50 px-2 py-1 text-xs font-semibold text-emerald-800"
                >
                  <Download size={14} /> Tải file mẫu
                </button>
              </div>
            )}
          </div>
          <button type="button" onClick={onClose}>
            <X size={18} />
          </button>
        </div>
        {importPreview.length > 0 && (
          <section className="mb-5 rounded-lg border border-slate-200 bg-slate-50 p-3">
            <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
              <div className="flex gap-4 text-sm">
                <b>Tổng: {importPreview.length}</b>
                <span className="text-emerald-700">
                  Hợp lệ: {importPreview.filter((item) => !item.error).length}
                </span>
                <span className="text-red-700">
                  Lỗi: {importPreview.filter((item) => item.error).length}
                </span>
              </div>
              <button
                type="button"
                disabled={!importPreview.some((item) => !item.error)}
                onClick={() =>
                  onImportRows(
                    importPreview
                      .filter((item) => !item.error)
                      .map((item) => item.row),
                  )
                }
                className="rounded bg-teal-800 px-3 py-2 text-sm font-semibold text-white disabled:opacity-50"
              >
                Lưu các dòng hợp lệ
              </button>
            </div>
            <div className="max-h-56 overflow-auto rounded border bg-white">
              <table className="min-w-[1100px] text-left text-xs">
                <thead className="sticky top-0 bg-slate-100">
                  <tr>
                    <th className="p-2">#</th>
                    <th className="p-2">Mã thuốc</th>
                    <th className="p-2">Tên thuốc</th>
                    <th className="p-2">Đơn giá (VNĐ)</th>
                    <th className="p-2">Hạn dùng</th>
                    <th className="p-2">Nhóm CLC</th>
                    <th className="p-2">Thực trạng</th>
                    {previewColumns.map((column) => (
                      <th className="p-2" key={column}>
                        {column}
                      </th>
                    ))}
                    <th className="p-2">Trạng thái</th>
                  </tr>
                </thead>
                <tbody>
                  {importPreview.map((item, index) => (
                    <tr className="border-t" key={`${item.row.code}-${index}`}>
                      <td className="p-2">{index + 1}</td>
                      <td className="p-2 font-semibold">
                        {item.row.code || "—"}
                      </td>
                      <td className="p-2">{item.row.name || "—"}</td>
                      <td className="p-2">{item.row.price || "—"}</td>
                      <td className="p-2">{item.row.expiry || "—"}</td>
                      <td className="p-2">{item.row.group || "—"}</td>
                      <td className="p-2">{item.row.condition || "—"}</td>
                      {previewColumns.map((column) => (
                        <td className="p-2" key={column}>
                          {item.row.custom[column] || "—"}
                        </td>
                      ))}
                      <td
                        className={`p-2 font-semibold ${item.error ? "text-red-700" : "text-emerald-700"}`}
                      >
                        {item.error || "Hợp lệ"}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>
        )}
        <div className="grid gap-3 md:grid-cols-2">
          <label className="text-sm">
            Mã thuốc
            <input
              value={draft.code}
              onChange={(event) => set("code", event.target.value)}
              className="mt-1 w-full rounded border p-2"
              placeholder="Ví dụ: B02BC07.2.10.MDH001"
            />
          </label>
          <label className="text-sm">
            Tên thuốc
            <input
              value={draft.name}
              onChange={(event) => set("name", event.target.value)}
              className="mt-1 w-full rounded border p-2"
            />
          </label>
          <label className="text-sm">
            Đơn giá
            <input
              value={draft.price || ""}
              onChange={(event) => set("price", event.target.value)}
              className="mt-1 w-full rounded border p-2"
              inputMode="numeric"
            />
          </label>
          <label className="text-sm">
            Hạn dùng
            <div className="mt-1">
              <CustomDatePicker
                value={draft.expiry}
                onChange={(value) => set("expiry", value)}
              />
            </div>
          </label>
          <label className="text-sm">
            Nhóm CLC
            <input
              value={draft.group}
              onChange={(event) => set("group", event.target.value)}
              className="mt-1 w-full rounded border p-2"
              placeholder="Ví dụ: Cận hạn"
            />
          </label>
          <label className="text-sm">
            Thực trạng
            <input
              value={draft.condition || ""}
              onChange={(event) => set("condition", event.target.value)}
              className="mt-1 w-full rounded border p-2"
            />
          </label>
        </div>
        <label className="mt-4 flex items-center gap-2 rounded-lg border border-blue-200 bg-blue-50 p-3 text-sm font-semibold text-blue-900">
          <input
            type="checkbox"
            checked={hasClcStock}
            onChange={(event) => setHasClcStock(event.target.checked)}
            className="h-4 w-4"
          />{" "}
          Có thêm cột Tồn CLC không?
        </label>
        {hasClcStock && (
          <div className="mt-3 rounded-lg border border-blue-200 bg-blue-50 p-3">
            <p className="mb-2 text-sm font-bold text-blue-900">
              Thông tin tồn CLC
            </p>
            <div className="grid gap-2 md:grid-cols-[150px_130px_130px_auto]">
              <select
                value={columnType}
                onChange={(event) => setColumnType(event.target.value)}
                className="rounded border bg-white p-2 text-sm"
              >
                <option value="BV">Tồn CLC BV</option>
                <option value="NT">Tồn CLC NT</option>
              </select>
              <input
                value={columnPeriod}
                onChange={(event) => setColumnPeriod(event.target.value)}
                onKeyDown={(event) =>
                  event.key === "Enter" && addCustomColumn()
                }
                className="rounded border bg-white p-2 text-sm"
                placeholder="Ngày/kỳ, ví dụ: 30/11"
              />
              <input
                value={columnValue}
                onChange={(event) => setColumnValue(event.target.value)}
                onKeyDown={(event) =>
                  event.key === "Enter" && addCustomColumn()
                }
                className="rounded border bg-white p-2 text-sm"
                inputMode="numeric"
                placeholder="Số lượng tồn"
              />
              <button
                type="button"
                onClick={addCustomColumn}
                className="w-fit justify-self-start whitespace-nowrap rounded bg-blue-700 px-2.5 py-2 text-xs font-semibold text-white"
              >
                Tạo cột
              </button>
            </div>
            <div className="mt-3 grid gap-3 md:grid-cols-2">
              {Object.keys(draft.custom).map((column) => (
                <label className="text-xs text-slate-700" key={column}>
                  {column}
                  <input
                    value={draft.custom[column] || ""}
                    onChange={(event) => setCustom(column, event.target.value)}
                    className="mt-1 w-full rounded border bg-white p-2 text-sm"
                    inputMode="numeric"
                  />
                </label>
              ))}
            </div>
          </div>
        )}
        <div className="mt-5 flex justify-end gap-2">
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg border px-4 py-2"
          >
            Hủy
          </button>
          <button
            type="button"
            onClick={save}
            className="rounded-lg bg-teal-800 px-4 py-2 font-semibold text-white"
          >
            Lưu
          </button>
        </div>
      </div>
    </div>
  );
}

function normalizeDateInput(value: string) {
  const match = value.trim().match(/^(\d{1,2})[-\/]?(\d{1,2})[-\/]?(\d{4})$/);
  if (!match) return value;
  return `${match[3]}-${match[2].padStart(2, "0")}-${match[1].padStart(2, "0")}`;
}
function toDateInputValue(value: string) {
  const normalized = normalizeDateInput(value);
  return /^\d{4}-\d{2}-\d{2}$/.test(normalized) ? normalized : "";
}
function formatDateForDisplay(value: string) {
  if (!value) return "";
  const [year, month, day] = value.split("-");
  return `${day}-${month}-${year}`;
}
function CustomDatePicker({
  value,
  onChange,
}: {
  value: string;
  onChange: (value: string) => void;
}) {
  const parsed = normalizeDateInput(value);
  const initial = /^\d{4}-\d{2}-\d{2}$/.test(parsed)
    ? new Date(`${parsed}T00:00:00`)
    : new Date();
  const [open, setOpen] = useState(false);
  const [yearMode, setYearMode] = useState(false);
  const pickerContainerRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const closeOnOutsideClick = (event: MouseEvent) => {
      if (
        pickerContainerRef.current &&
        !pickerContainerRef.current.contains(event.target as Node)
      )
        setOpen(false);
    };
    document.addEventListener("mousedown", closeOnOutsideClick);
    return () => document.removeEventListener("mousedown", closeOnOutsideClick);
  }, []);
  const [month, setMonth] = useState(
    new Date(initial.getFullYear(), initial.getMonth(), 1),
  );
  const selected = /^\d{4}-\d{2}-\d{2}$/.test(parsed) ? parsed : "";
  const firstDay = new Date(month.getFullYear(), month.getMonth(), 1).getDay();
  const daysInMonth = new Date(
    month.getFullYear(),
    month.getMonth() + 1,
    0,
  ).getDate();
  const cells = Array.from({ length: 42 }, (_, index) => index - firstDay + 1);
  const choose = (day: number) => {
    const date = new Date(month.getFullYear(), month.getMonth(), day);
    onChange(
      `${String(date.getDate()).padStart(2, "0")}-${String(date.getMonth() + 1).padStart(2, "0")}-${date.getFullYear()}`,
    );
    setOpen(false);
  };
  return (
    <div ref={pickerContainerRef} className="relative">
      <div className="flex">
        <input
          type="text"
          value={value}
          onChange={(event) => onChange(event.target.value)}
          onKeyDown={(event) => {
            if (event.key === "Enter") onChange(normalizeDateInput(value));
          }}
          className="w-full rounded border p-2 pr-10"
          placeholder="Nhập ngày hết hạn"
        />
        <button
          type="button"
          onClick={() => {
            setMonth(new Date(initial.getFullYear(), initial.getMonth(), 1));
            setOpen((current) => !current);
          }}
          className="absolute right-1 top-1 rounded p-1 text-slate-500 hover:bg-slate-100"
        >
          📅
        </button>
      </div>
      {open && (
        <div
          onWheel={(event) => {
            event.preventDefault();
            setMonth(
              (current) =>
                new Date(
                  current.getFullYear(),
                  current.getMonth() + (event.deltaY > 0 ? 1 : -1),
                  1,
                ),
            );
          }}
          className="absolute left-0 top-11 z-40 w-72 rounded-xl border border-slate-200 bg-white p-3 text-slate-800 shadow-xl"
        >
          <div className="flex items-center justify-between">
            <button
              type="button"
              onClick={() =>
                setMonth(
                  (current) =>
                    new Date(current.getFullYear(), current.getMonth() - 1, 1),
                )
              }
              className="rounded px-2 py-1 text-lg hover:bg-slate-100"
            >
              ▲
            </button>
            <button
              type="button"
              onClick={() => setYearMode((current) => !current)}
              className="rounded px-2 py-1 font-bold capitalize hover:bg-slate-100"
            >
              {month.toLocaleDateString("vi-VN", {
                month: "long",
                year: "numeric",
              })}
            </button>
            <button
              type="button"
              onClick={() =>
                setMonth(
                  (current) =>
                    new Date(current.getFullYear(), current.getMonth() + 1, 1),
                )
              }
              className="rounded px-2 py-1 text-lg hover:bg-slate-100"
            >
              ▼
            </button>
          </div>
          {yearMode ? (
            <div className="grid max-h-56 grid-cols-3 gap-2 overflow-y-auto p-2">
              {Array.from(
                { length: 21 },
                (_, index) => month.getFullYear() - 10 + index,
              ).map((year) => (
                <button
                  type="button"
                  key={year}
                  onClick={() => {
                    setMonth(new Date(year, month.getMonth(), 1));
                    setYearMode(false);
                  }}
                  className={`rounded-lg border px-2 py-2 text-sm ${year === month.getFullYear() ? "border-teal-600 bg-teal-50 font-bold text-teal-700" : "border-slate-200 hover:bg-slate-50"}`}
                >
                  {year}
                </button>
              ))}
            </div>
          ) : (
            <div className="mt-3 grid grid-cols-7 gap-1 text-center text-xs text-slate-500">
              {["CN", "T2", "T3", "T4", "T5", "T6", "T7"].map((day) => (
                <span key={day}>{day}</span>
              ))}
              {cells.map((day, index) => {
                const valid = day > 0 && day <= daysInMonth;
                const dateValue = valid
                  ? `${month.getFullYear()}-${String(month.getMonth() + 1).padStart(2, "0")}-${String(day).padStart(2, "0")}`
                  : "";
                return (
                  <button
                    type="button"
                    disabled={!valid}
                    onClick={() => valid && choose(day)}
                    className={`h-8 rounded text-sm ${!valid ? "text-slate-300" : selected === dateValue ? "rounded-full bg-teal-600 font-bold text-white" : "hover:bg-slate-100"}`}
                    key={`${month.getTime()}-${index}`}
                  >
                    {valid ? day : ""}
                  </button>
                );
              })}
            </div>
          )}
        </div>
      )}
    </div>
  );
}

