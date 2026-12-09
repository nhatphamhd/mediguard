export type InventoryDetail = {
  code: string;
  name: string;
  price: number;
  expiry: string;
  startBV: number;
  endBV: number;
  startNT: number;
  endNT: number;
  diff?: number;
  status?: string;
};

export type InventorySummaryState = {
  fromDate: string;
  toDate: string;
  hasData: boolean;
  details: InventoryDetail[];
};

export const INVENTORY_SUMMARY_KEY = "mediguard_inventory_summary";
export const INVENTORY_SUMMARY_EVENT = "mediguard-inventory-summary-changed";
export const ASSIGNMENT_ROWS_EVENT = "mediguard-assignment-rows-changed";

let assignmentRowsCache: (string | number)[][] = [];

export function publishAssignmentRows(rows: (string | number)[][]) {
  assignmentRowsCache = rows;
  if (typeof window !== "undefined") {
    window.dispatchEvent(new CustomEvent(ASSIGNMENT_ROWS_EVENT));
  }
}

export function readAssignmentRows() {
  return assignmentRowsCache;
}

function normalizeMedicineCode(value: unknown) {
  return String(value ?? "")
    .replace(String.fromCharCode(160), " ")
    .trim()
    .toUpperCase();
}

function normalizeInventoryStatus(value: unknown, opening: number, closing: number) {
  const raw = String(value ?? "")
    .replace(/^Số mã\s+/i, "")
    .trim()
    .toLowerCase();
  if (raw.includes("giảm")) return "Giảm tồn";
  if (raw.includes("tăng")) return "Tăng tồn";
  if (raw.includes("đứng yên")) return "Đứng yên";
  return closing < opening ? "Giảm tồn" : closing > opening ? "Tăng tồn" : "Đứng yên";
}

export function readInventorySummary(): InventorySummaryState | null {
  if (typeof window === "undefined") return null;
  try {
    const value = JSON.parse(localStorage.getItem(INVENTORY_SUMMARY_KEY) || "null");
    if (!value?.fromDate || !value?.toDate || !Array.isArray(value.details)) return null;
    return value as InventorySummaryState;
  } catch {
    return null;
  }
}

export function publishInventorySummary(summary: InventorySummaryState | null) {
  if (typeof window === "undefined") return;
  if (summary) localStorage.setItem(INVENTORY_SUMMARY_KEY, JSON.stringify(summary));
  else localStorage.removeItem(INVENTORY_SUMMARY_KEY);
  window.dispatchEvent(new CustomEvent(INVENTORY_SUMMARY_EVENT));
}

export function applyInventoryToAssignmentRow(row: (string | number)[], summary: InventorySummaryState | null) {
  const next = [...row];
  const clearIndexes = [11, 12, 13, 14, 15, 16, 18];
  if (!summary) {
    clearIndexes.forEach((index) => { next[index] = ""; });
    return next;
  }
  const code = normalizeMedicineCode(row[0]);
  const detail = summary.details.find((item) => normalizeMedicineCode(item.code) === code);
  if (!detail) {
    clearIndexes.forEach((index) => { next[index] = ""; });
    return next;
  }
  const warehouse = String(row[3] ?? "").trim().toUpperCase();
  const opening = warehouse === "NT" ? detail.startNT : detail.startBV;
  const closing = warehouse === "NT" ? detail.endNT : detail.endBV;
  const difference = typeof detail.diff === "number" ? Math.max(-detail.diff, 0) : Math.max(opening - closing, 0);
  const status = normalizeInventoryStatus(detail.status, opening, closing);
  next[11] = opening;
  next[12] = closing;
  // Dashboard “Chênh lệch SL” -> assignment “SL giảm (+)”
  next[13] = difference;
  // Dashboard “Trạng thái” -> assignment “Đánh giá hiệu quả”
  next[14] = status;
  next[15] = difference * detail.price;
  next[16] = summary.toDate;
  next[18] = summary.toDate;
  return next;
}

export function deriveEmployeeRows(
  assignmentRows: (string | number)[][],
  summary: InventorySummaryState | null,
  headers: string[],
) {
  const employeeMap = new Map<string, { employee: string; teams: Set<string>; assigned: number; decrease: number; steady: number; increase: number; incomplete: number; value: number }>();
  const detailCodes = new Set(summary?.details.map((detail) => normalizeMedicineCode(detail.code)) ?? []);
  const excludedParticipants = new Set([
    "tất cả dsls",
    "tất cả dược lâm sàng",
    "chưa phân công",
    "không phân công",
    "-",
    "—",
  ]);
  assignmentRows.forEach((rawRow) => {
    const hasSelectedSummary = Boolean(summary?.hasData);
    const row = hasSelectedSummary ? applyInventoryToAssignmentRow(rawRow, summary) : [...rawRow];
    // With an active date range, only rows that exist in the dashboard result
    // are counted. Without a range, retain the baseline assignment list so the
    // employee page is still useful before the first lookup.
    if (hasSelectedSummary && (!row[14] || !detailCodes.has(normalizeMedicineCode(row[0])))) return;
    const participants = [
      ...String(row[8] ?? "").split(/[,;/，]+/).map((name) => ({ name: name.trim(), team: "Cung ứng" })),
      ...String(row[9] ?? "").split(/[,;/，]+/).map((name) => ({ name: name.trim(), team: "DLS" })),
    ].filter((participant) => participant.name && !excludedParticipants.has(participant.name.toLowerCase()));
    const uniqueParticipants = new Map<string, { name: string; teams: Set<string> }>();
    participants.forEach((participant) => {
      const key = participant.name.toLowerCase();
      const current = uniqueParticipants.get(key) || { name: participant.name, teams: new Set<string>() };
      current.teams.add(participant.team);
      uniqueParticipants.set(key, current);
    });
    if (!uniqueParticipants.size) return;
    const status = normalizeInventoryStatus(row[14], 0, 0);
    const value = Number(row[15] ?? 0) || 0;
    uniqueParticipants.forEach((participant, key) => {
      const current = employeeMap.get(key) || { employee: participant.name, teams: new Set<string>(), assigned: 0, decrease: 0, steady: 0, increase: 0, incomplete: 0, value: 0 };
      participant.teams.forEach((team) => current.teams.add(team));
      current.assigned += 1;
      if (status === "Giảm tồn") current.decrease += 1;
      else if (status === "Tăng tồn") current.increase += 1;
      else if (status === "Đứng yên") current.steady += 1;
      else current.incomplete += 1;
      current.value += value;
      employeeMap.set(key, current);
    });
  });
  return Array.from(employeeMap.values()).map((item) => {
    const enoughData = item.assigned - item.incomplete;
    const completionRate = enoughData > 0 ? (item.decrease / enoughData) * 100 : 0;
    return [item.employee, Array.from(item.teams).join(" / "), item.assigned, item.decrease, item.steady, item.increase, item.incomplete, completionRate, item.value, 0, item.assigned] as (string | number)[];
  }).filter((row) => row.length === headers.length);
}

