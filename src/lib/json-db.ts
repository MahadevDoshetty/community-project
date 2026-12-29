import { randomUUID } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import type { NextRequest } from "next/server";
import { buildAppDataFromState, createLoanInState, createVendorInState, recordPaymentInState, updateVendorInState, type AuditEntry, type LocalState, type Role, type User } from "@/lib/local-store";
import { seedInitialState, type Vendor } from "@/lib/local-store";

const databasePath = join(process.cwd(), "data", "saathi.json");
type MemoryAccount = { mobile: string; password: string; role: Role; name: string; vendorId?: string };
const accounts = new Map<string, MemoryAccount>();
const sessions = new Map<string, User>();

function seedAccounts(state: LocalState) {
  accounts.clear();
  accounts.set("admin", { mobile: "admin", password: "Saathi@2026", role: "admin", name: "Saathi Administrator" });
  state.vendors.forEach((vendor) => {
    const credentials = vendor.vendorCode === "VND-0001" ? { loginId: "lakshmi", password: "Lakshmi@2026" }
      : vendor.vendorCode === "VND-0002" ? { loginId: "ramesh", password: "Ramesh@2026" }
      : { loginId: vendor.mobile.toLowerCase(), password: "Vendor@2026" };
    accounts.set(credentials?.loginId ?? vendor.mobile, { mobile: credentials?.loginId ?? vendor.mobile, password: credentials?.password ?? "Vendor@2026", role: "vendor", name: vendor.fullName, vendorId: vendor._id });
  });
}

function writeState(state: LocalState) {
  const persistent = state;
  mkdirSync(dirname(databasePath), { recursive: true });
  const temporaryPath = `${databasePath}.${randomUUID()}.tmp`;
  writeFileSync(temporaryPath, `${JSON.stringify(persistent, null, 2)}\n`, "utf8");
  renameSync(temporaryPath, databasePath);
}
function ensureDatabase(): LocalState {
  mkdirSync(dirname(databasePath), { recursive: true });
  if (!existsSync(databasePath)) {
    const state = seedInitialState();
    seedAccounts(state);
    writeState(state);
    return state;
  }
  try {
    const parsed = JSON.parse(readFileSync(databasePath, "utf8")) as LocalState;
    if (parsed.version !== 1 || !Array.isArray(parsed.vendors) || !Array.isArray(parsed.loans) || !Array.isArray(parsed.schedule) || !Array.isArray(parsed.payments) || !Array.isArray(parsed.audit)) throw new Error("Invalid JSON data store");
    if (accounts.size === 0) seedAccounts(parsed);
    return parsed;
  } catch (error) {
    console.error("Unable to read the Saathi JSON data store", error);
    throw new Error(`Cannot read data/saathi.json. Restore a valid backup before continuing. ${error instanceof Error ? error.message : ""}`);
  }
}
export function getJsonState() { return ensureDatabase(); }
function commitState(state: LocalState) { writeState(state); }

export function loginWithMemoryCredentials(loginId: string, password: string) {
  const state = ensureDatabase();
  const account = accounts.get(loginId.trim().toLowerCase());
  if (!account || account.password !== password) return null;
  if (account.role === "vendor" && (!account.vendorId || state.vendors.find((vendor) => vendor._id === account.vendorId)?.status !== "active")) return null;
  const user: User = { id: account.mobile, name: account.name, role: account.role, vendorId: account.vendorId };
  const token = randomUUID(); sessions.set(token, user);
  return { user, token };
}
export function userFromRequest(request: NextRequest) {
  const bearer = request.headers.get("authorization")?.replace(/^Bearer\s+/i, "");
  return bearer ? sessions.get(bearer) ?? null : null;
}
export function logoutMemorySession(request: NextRequest) {
  const bearer = request.headers.get("authorization")?.replace(/^Bearer\s+/i, "");
  if (bearer) sessions.delete(bearer);
}
export function changeMemoryPassword(user: User, currentPassword: string, newPassword: string) {
  if (newPassword.length < 8) throw new Error("Use at least 8 characters for the new password.");
  const account = accounts.get(user.id.toLowerCase());
  if (!account || account.password !== currentPassword) throw new Error("Current password is incorrect.");
  account.password = newPassword;
  const state = ensureDatabase(); state.audit.unshift({ id: `AUD-${randomUUID().slice(0, 10)}`, action: "account.password_changed", entityType: "User", entityId: user.id, createdAt: new Date().toISOString() }); commitState(state);
}
function requireAdmin(user: User) { if (user.role !== "admin") throw new Error("Administrator access required."); }
export function dataForUser(user: User) { return buildAppDataFromState(user, ensureDatabase()); }
export function vendorProfile(user: User, id: string) {
  requireAdmin(user);
  const state = ensureDatabase(); const vendor = state.vendors.find((item) => item._id === id);
  if (!vendor) throw new Error("Vendor not found.");
  const view = buildAppDataFromState(user, state);
  return { vendor, loans: view.loans.filter((loan) => loan.vendorId._id === id), payments: view.payments.filter((payment) => payment.vendorId._id === id), schedule: view.schedule.filter((row) => row.vendorId._id === id) };
}
export function listVendors(user: User, query = "") {
  requireAdmin(user);
  const view = dataForUser(user); const q = query.trim().toLowerCase();
  return { vendors: view.vendors.filter((vendor) => !q || [vendor.fullName, vendor.mobile, vendor.vendorCode, vendor.businessName].join(" ").toLowerCase().includes(q)) };
}
export function saveVendor(user: User, input: Omit<Vendor, "_id" | "vendorCode" | "createdAt">) {
  requireAdmin(user); const state = ensureDatabase();
  if ([input.fullName, input.businessName, input.businessCategory, input.address, input.district].some((value) => !value.trim())) throw new Error("Complete all required vendor details.");
  const vendor = createVendorInState(state, input);
  const temporaryPassword = `Vendor-${randomUUID().slice(0, 6)}`;
  const id = input.mobile.toLowerCase();
  accounts.set(id, { mobile: id, password: temporaryPassword, role: "vendor", name: vendor.fullName, vendorId: vendor._id });
  commitState(state); return { vendor, temporaryPassword, loginId: id };
}
export function editVendor(user: User, id: string, input: Omit<Vendor, "_id" | "vendorCode" | "createdAt">) {
  requireAdmin(user); const state = ensureDatabase(); const vendor = updateVendorInState(state, id, input);
  for (const account of accounts.values()) if (account.vendorId === id) { accounts.delete(account.mobile); account.mobile = input.mobile.toLowerCase(); account.name = input.fullName; accounts.set(account.mobile, account); break; }
  commitState(state); return vendor;
}
export function listLoans(user: User, query = "") {
  const view = dataForUser(user); const q = query.trim().toLowerCase();
  return { loans: view.loans.filter((loan) => !q || [loan.loanId, loan.vendorId.fullName, loan.vendorId.vendorCode].join(" ").toLowerCase().includes(q)) };
}
export function saveLoan(user: User, input: Parameters<typeof createLoanInState>[1]) {
  if (user.role === "admin") requireAdmin(user);
  else if (!user.vendorId || input.vendorId !== user.vendorId) throw new Error("You can only add a loan to your own account.");
  const state = ensureDatabase(); const result = createLoanInState(state, input); commitState(state); return result;
}
export function savePayment(user: User, input: Omit<Parameters<typeof recordPaymentInState>[1], "recordedBy">) {
  requireAdmin(user); const state = ensureDatabase(); const result = recordPaymentInState(state, { ...input, recordedBy: user.name }); commitState(state); return result;
}
export function listPayments(user: User, query = "") {
  const view = dataForUser(user); const q = query.trim().toLowerCase();
  return { payments: view.payments.filter((payment) => !q || [payment.paymentId, payment.vendorId.fullName, payment.vendorId.vendorCode, payment.loanId.loanId].join(" ").toLowerCase().includes(q)) };
}
export function paymentReceipt(user: User, id: string) {
  const state = ensureDatabase(); const view = dataForUser(user);
  const payment = view.payments.find((item) => item.paymentId === id || item._id === id);
  if (!payment || user.role === "vendor" && payment.vendorId._id !== user.vendorId) throw new Error("Payment receipt not found.");
  return { payment: { ...payment, remainingBalance: state.payments.find((item) => item._id === payment._id)?.remainingBalance ?? 0, recordedBy: { name: state.payments.find((item) => item._id === payment._id)?.recordedBy ?? "Saathi Administrator" } } };
}
export function notificationsFor(user: User) {
  const view = dataForUser(user); const today = new Date().toISOString().slice(0, 10); const tomorrow = new Date(Date.now() + 86400000).toISOString().slice(0, 10);
  const notifications = [
    ...view.schedule.filter((row) => row.status === "overdue").map((row) => ({ id: `overdue-${row._id}`, type: "overdue", title: "Repayment overdue", message: `${row.vendorId.fullName} · ${row.loanId.loanId} has ${row.remainingAmount} paise outstanding.`, createdAt: row.dueDate })),
    ...view.schedule.filter((row) => row.status !== "paid" && row.dueDate.slice(0, 10) === today).map((row) => ({ id: `today-${row._id}`, type: "due_today", title: "Repayment due today", message: `${row.vendorId.fullName} · instalment ${row.installmentNumber}.`, createdAt: row.dueDate })),
    ...view.schedule.filter((row) => row.status !== "paid" && row.dueDate.slice(0, 10) === tomorrow).map((row) => ({ id: `tomorrow-${row._id}`, type: "due_tomorrow", title: "Repayment due tomorrow", message: `${row.vendorId.fullName} · instalment ${row.installmentNumber}.`, createdAt: row.dueDate })),
    ...view.payments.slice(0, 8).map((payment) => ({ id: `payment-${payment._id}`, type: "payment_recorded", title: "Payment successfully recorded", message: `${payment.vendorId.fullName} · ${payment.paymentId}.`, createdAt: payment.createdAt })),
    ...getJsonState().loans.filter((loan) => loan.status === "completed").map((loan) => ({ id: `completed-${loan._id}`, type: "loan_completed", title: "Loan fully repaid", message: `${view.vendors.find((item) => item._id === loan.vendorId)?.fullName ?? "Loan"} · ${loan.loanId}.`, createdAt: loan.createdAt })),
  ];
  return { notifications: notifications.sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()).slice(0, 30) };
}
export function makeJsonCollectionsCsv(user: User) {
  const view = dataForUser(user); const rows = [["Payment ID", "Date", "Vendor", "Vendor ID", "Loan ID", "Amount (INR)", "Method", "Reference"], ...view.reports.payments.map((payment) => [payment.paymentId, payment.paymentDate.slice(0, 10), payment.vendorId.fullName, payment.vendorId.vendorCode, payment.loanId.loanId, (payment.amount / 100).toFixed(2), payment.paymentMethod, payment.transactionReference ?? ""])];
  return rows.map((row) => row.map((cell) => `"${String(cell).replaceAll('"', '""')}"`).join(",")).join("\r\n");
}
export function auditLogSnapshot(): AuditEntry[] { return ensureDatabase().audit; }
