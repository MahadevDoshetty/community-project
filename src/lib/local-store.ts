import { allocatePayment, calculateLoan, generateSchedule, outstandingBalance, type Frequency, type InterestType } from "@/lib/finance";
import { formatINR } from "@/lib/format";

export type Role = "admin" | "vendor";
export type User = { id: string; name: string; role: Role; vendorId?: string };
export type Vendor = { _id: string; vendorCode: string; fullName: string; mobile: string; businessName: string; businessCategory: string; address: string; district: string; pinCode: string; status: "active" | "inactive"; createdAt: string };
export type ScheduleRow = { _id: string; loanId: string; vendorId: string; installmentNumber: number; dueDate: string; dueAmount: number; paidAmount: number; remainingAmount: number; status: "paid" | "partial" | "pending" | "overdue" };
export type Loan = { _id: string; loanId: string; vendorId: string; principalAmount: number; interestRateBps: number; interestType: InterestType; totalInterest: number; totalRepayment: number; repaymentFrequency: Frequency; numberOfInstallments: number; installmentAmount: number; startDate: string; firstRepaymentDate: string; endDate: string; totalAmountPaid: number; outstandingAmount: number; status: "active" | "completed" | "overdue" | "cancelled"; notes?: string; createdAt: string };
export type Payment = { _id: string; paymentId: string; idempotencyKey: string; loanId: string; vendorId: string; amount: number; remainingBalance: number; paymentDate: string; paymentMethod: "cash" | "upi" | "bank_transfer"; transactionReference?: string; recordedBy: string; createdAt: string };
export type LocalAccount = { mobile: string; password: string; role: Role; name: string; vendorId?: string };
export type AuditEntry = { id: string; action: string; entityType: string; entityId: string; createdAt: string; reason?: string };
export type LocalState = { version: 1; vendors: Vendor[]; loans: Loan[]; schedule: ScheduleRow[]; payments: Payment[]; accounts: LocalAccount[]; audit: AuditEntry[] };
export type DataView = {
  vendors: Array<Vendor & { loans: number; outstandingAmount: number }>;
  loans: Array<Omit<Loan, "vendorId"> & { vendorId: Vendor }>;
  payments: Array<Omit<Payment, "vendorId" | "loanId"> & { vendorId: Vendor; loanId: Pick<Loan, "_id" | "loanId"> }>;
  schedule: Array<Omit<ScheduleRow, "vendorId" | "loanId"> & { vendorId: Vendor; loanId: Pick<Loan, "_id" | "loanId" | "repaymentFrequency"> }>;
  dashboard: { stats: Record<string, number>; upcoming: DataView["schedule"]; overdue: DataView["schedule"]; recent: DataView["payments"] };
  reports: { totals: Record<string, number>; byVendor: Array<{ name: string; code: string; total: number }>; payments: DataView["payments"]; overdue: DataView["schedule"] };
  me?: { vendor: Vendor; loans: Loan[]; schedule: DataView["schedule"]; payments: DataView["payments"] };
};

const DATA_KEY = "saathi.local-data.v1";
const SESSION_KEY = "saathi.local-session.v1";
const today = () => new Date().toISOString().slice(0, 10);
const uniqueId = (prefix: string) => `${prefix}-${crypto.randomUUID().replaceAll("-", "").slice(0, 10).toUpperCase()}`;
const audit = (action: string, entityType: string, entityId: string): AuditEntry => ({ id: uniqueId("AUD"), action, entityType, entityId, createdAt: new Date().toISOString() });

export function seedDemoState(now = new Date()): LocalState {
  const dateAt = (offset: number) => { const date = new Date(now); date.setDate(date.getDate() + offset); return date; };
  const vendors: Vendor[] = [
    { _id: "vendor-lakshmi", vendorCode: "VND-0001", fullName: "Lakshmi Devi", mobile: "9890000001", businessName: "Lakshmi Fruit Stall", businessCategory: "Fresh produce", address: "Market Road, Ward 4", district: "Mysuru", pinCode: "570001", status: "active", createdAt: now.toISOString() },
    { _id: "vendor-ramesh", vendorCode: "VND-0002", fullName: "Ramesh Kumar", mobile: "9890000002", businessName: "Ramesh General Store", businessCategory: "Retail grocery", address: "Temple Street, Ward 2", district: "Mysuru", pinCode: "570004", status: "active", createdAt: now.toISOString() },
  ];
  const accounts: LocalAccount[] = [
    { mobile: "9000000000", password: "admin123", role: "admin", name: "Saathi Administrator" },
    { mobile: vendors[0].mobile, password: "vendor123", role: "vendor", name: vendors[0].fullName, vendorId: vendors[0]._id },
    { mobile: vendors[1].mobile, password: "vendor123", role: "vendor", name: vendors[1].fullName, vendorId: vendors[1]._id },
  ];
  const terms = [
    { vendor: vendors[0], principalAmount: 1_000_000, rate: 1000, frequency: "daily" as const, count: 55, firstOffset: -3 },
    { vendor: vendors[1], principalAmount: 2_500_000, rate: 800, frequency: "weekly" as const, count: 20, firstOffset: 4 },
  ];
  const loans: Loan[] = [];
  const schedule: ScheduleRow[] = [];
  for (const [index, term] of terms.entries()) {
    const firstDate = dateAt(term.firstOffset); firstDate.setHours(0, 0, 0, 0);
    const calculated = calculateLoan(term.principalAmount, term.rate, "flat", term.count);
    const entries = generateSchedule(firstDate, term.frequency, calculated.installments);
    const loanId = `loan-demo-${index + 1}`;
    loans.push({ _id: loanId, loanId: `LOAN-2026-000${index + 1}`, vendorId: term.vendor._id, principalAmount: calculated.principalAmount, interestRateBps: term.rate, interestType: "flat", totalInterest: calculated.totalInterest, totalRepayment: calculated.totalRepayment, repaymentFrequency: term.frequency, numberOfInstallments: term.count, installmentAmount: calculated.installmentAmount, startDate: dateAt(term.firstOffset - 2).toISOString(), firstRepaymentDate: entries[0].dueDate.toISOString(), endDate: entries[entries.length - 1].dueDate.toISOString(), totalAmountPaid: 0, outstandingAmount: calculated.totalRepayment, status: "active", notes: "Fictional sample loan for trying the demo.", createdAt: now.toISOString() });
    schedule.push(...entries.map((entry) => ({ _id: `${loanId}-inst-${entry.installmentNumber}`, loanId, vendorId: term.vendor._id, installmentNumber: entry.installmentNumber, dueDate: entry.dueDate.toISOString(), dueAmount: entry.dueAmount, paidAmount: 0, remainingAmount: entry.dueAmount, status: "pending" as const })));
  }
  const firstLoan = loans[0];
  const samplePaymentAmount = 40_000;
  const allocated = allocatePayment(schedule.filter((row) => row.loanId === firstLoan._id).map((row) => ({ installmentNumber: row.installmentNumber, dueDate: new Date(row.dueDate), dueAmount: row.dueAmount, paidAmount: row.paidAmount })), samplePaymentAmount, now);
  for (const row of allocated) {
    const stored = schedule.find((item) => item._id === `${firstLoan._id}-inst-${row.installmentNumber}`)!;
    Object.assign(stored, { paidAmount: row.paidAmount, remainingAmount: row.remainingAmount, status: row.status });
  }
  firstLoan.totalAmountPaid = samplePaymentAmount;
  firstLoan.outstandingAmount = outstandingBalance(allocated);
  const payments: Payment[] = [{ _id: "payment-demo-1", paymentId: "PAY-DEMO-0001", idempotencyKey: "demo-payment-0001", loanId: firstLoan._id, vendorId: firstLoan.vendorId, amount: samplePaymentAmount, remainingBalance: firstLoan.outstandingAmount, paymentDate: now.toISOString(), paymentMethod: "cash", transactionReference: "SAMPLE-CASH-001", recordedBy: "Saathi Administrator", createdAt: now.toISOString() }];
  return { version: 1, vendors, loans, schedule, payments, accounts, audit: [audit("demo.seeded", "Workspace", "local")] };
}

function browserStorage(): Storage {
  if (typeof window === "undefined") throw new Error("Browser storage is not available during server rendering.");
  return window.localStorage;
}
export function readLocalState(): LocalState {
  const storage = browserStorage();
  const saved = storage.getItem(DATA_KEY);
  if (!saved) { const initial = seedDemoState(); storage.setItem(DATA_KEY, JSON.stringify(initial)); return initial; }
  try {
    const parsed: unknown = JSON.parse(saved);
    if (isLocalState(parsed)) return parsed;
  } catch { /* Reset corrupted demo data below. */ }
  const reset = seedDemoState(); storage.setItem(DATA_KEY, JSON.stringify(reset)); return reset;
}
function isLocalState(value: unknown): value is LocalState {
  if (typeof value !== "object" || value === null) return false;
  const record = value as Record<string, unknown>;
  return record.version === 1 && Array.isArray(record.vendors) && Array.isArray(record.loans) && Array.isArray(record.schedule) && Array.isArray(record.payments) && Array.isArray(record.accounts);
}
function writeLocalState(state: LocalState) { browserStorage().setItem(DATA_KEY, JSON.stringify(state)); }
export function resetLocalState() { const state = seedDemoState(); writeLocalState(state); clearLocalSession(); return state; }
export function authenticateLocal(mobile: string, password: string): User | null {
  const state = readLocalState();
  const account = state.accounts.find((item) => item.mobile === mobile.trim() && item.password === password);
  if (!account) return null;
  if (account.role === "vendor" && (!account.vendorId || state.vendors.find((vendor) => vendor._id === account.vendorId)?.status !== "active")) return null;
  const user: User = { id: account.mobile, name: account.name, role: account.role, vendorId: account.vendorId };
  browserStorage().setItem(SESSION_KEY, JSON.stringify(user));
  return user;
}
export function readLocalSession(): User | null {
  try { const raw = browserStorage().getItem(SESSION_KEY); return raw ? JSON.parse(raw) as User : null; }
  catch { return null; }
}
export function clearLocalSession() { browserStorage().removeItem(SESSION_KEY); }
export function changeLocalPassword(userId: string, currentPassword: string, newPassword: string) {
  if (newPassword.length < 6) throw new Error("Use at least 6 characters for the demo password.");
  const state = readLocalState(); const account = state.accounts.find((item) => item.mobile === userId);
  if (!account || account.password !== currentPassword) throw new Error("Current password is incorrect.");
  account.password = newPassword; state.audit.unshift(audit("account.password_changed", "User", userId)); writeLocalState(state);
}

export function createLocalVendor(input: Omit<Vendor, "_id" | "vendorCode" | "createdAt">) {
  const state = readLocalState();
  if (!/^\+?[0-9]{10,15}$/.test(input.mobile)) throw new Error("Enter a valid mobile number.");
  if (!/^[0-9]{6}$/.test(input.pinCode)) throw new Error("Enter a valid 6-digit PIN code.");
  if (state.vendors.some((vendor) => vendor.mobile === input.mobile)) throw new Error("A vendor is already registered with this mobile number.");
  const id = uniqueId("vendor"); const code = `VND-${String(state.vendors.length + 1).padStart(4, "0")}`;
  const vendor: Vendor = { ...input, _id: id, vendorCode: code, createdAt: new Date().toISOString() };
  const temporaryPassword = `Vendor-${crypto.randomUUID().slice(0, 6)}`;
  state.vendors.unshift(vendor); state.accounts.push({ mobile: vendor.mobile, password: temporaryPassword, role: "vendor", name: vendor.fullName, vendorId: id });
  state.audit.unshift(audit("vendor.created", "Vendor", id)); writeLocalState(state);
  return { vendor, temporaryPassword };
}
export function updateLocalVendor(id: string, input: Omit<Vendor, "_id" | "vendorCode" | "createdAt">) {
  const state = readLocalState(); const vendor = state.vendors.find((item) => item._id === id);
  if (!vendor) throw new Error("Vendor not found.");
  if (!/^\+?[0-9]{10,15}$/.test(input.mobile)) throw new Error("Enter a valid mobile number.");
  if (!/^[0-9]{6}$/.test(input.pinCode)) throw new Error("Enter a valid 6-digit PIN code.");
  if (state.vendors.some((item) => item._id !== id && item.mobile === input.mobile)) throw new Error("A vendor is already registered with this mobile number.");
  Object.assign(vendor, input);
  const account = state.accounts.find((item) => item.vendorId === id);
  if (account) { account.mobile = input.mobile; account.name = input.fullName; }
  state.audit.unshift(audit("vendor.updated", "Vendor", id)); writeLocalState(state); return vendor;
}
export function createLocalLoan(input: { vendorId: string; principalAmount: number; interestRateBps: number; interestType: InterestType; repaymentFrequency: Frequency; numberOfInstallments: number; startDate: string; firstRepaymentDate: string; notes?: string }) {
  const state = readLocalState(); const vendor = state.vendors.find((item) => item._id === input.vendorId && item.status === "active");
  if (!vendor) throw new Error("Select an active registered vendor.");
  if (new Date(input.firstRepaymentDate) < new Date(input.startDate)) throw new Error("First repayment cannot be before the loan start date.");
  const calculation = calculateLoan(input.principalAmount, input.interestRateBps, input.interestType, input.numberOfInstallments);
  const generated = generateSchedule(new Date(input.firstRepaymentDate), input.repaymentFrequency, calculation.installments);
  const id = uniqueId("loan"); const loanCode = uniqueId("LOAN");
  const loan: Loan = { _id: id, loanId: loanCode, vendorId: vendor._id, principalAmount: calculation.principalAmount, interestRateBps: input.interestRateBps, interestType: input.interestType, totalInterest: calculation.totalInterest, totalRepayment: calculation.totalRepayment, repaymentFrequency: input.repaymentFrequency, numberOfInstallments: input.numberOfInstallments, installmentAmount: calculation.installmentAmount, startDate: input.startDate, firstRepaymentDate: generated[0].dueDate.toISOString(), endDate: generated.at(-1)!.dueDate.toISOString(), totalAmountPaid: 0, outstandingAmount: calculation.totalRepayment, status: "active", notes: input.notes, createdAt: new Date().toISOString() };
  const schedule = generated.map((row) => ({ _id: `${id}-inst-${row.installmentNumber}`, loanId: id, vendorId: vendor._id, installmentNumber: row.installmentNumber, dueDate: row.dueDate.toISOString(), dueAmount: row.dueAmount, paidAmount: 0, remainingAmount: row.dueAmount, status: "pending" as const }));
  state.loans.unshift(loan); state.schedule.push(...schedule); state.audit.unshift(audit("loan.created", "Loan", id)); writeLocalState(state);
  return { loan, schedule, calculation };
}
export function recordLocalPayment(input: { loanId: string; amount: number; paymentDate: string; paymentMethod: Payment["paymentMethod"]; transactionReference?: string; idempotencyKey: string; recordedBy: string }) {
  const state = readLocalState();
  const existing = state.payments.find((payment) => payment.idempotencyKey === input.idempotencyKey);
  if (existing) return { payment: existing, remainingLoanBalance: existing.remainingBalance, duplicate: true };
  const loan = state.loans.find((item) => item._id === input.loanId && ["active", "overdue"].includes(item.status));
  if (!loan) throw new Error("Loan is not active.");
  if (!Number.isSafeInteger(input.amount) || input.amount < 1) throw new Error("Payment must be greater than zero.");
  if (input.amount > loan.outstandingAmount) throw new Error("Payment exceeds the outstanding balance.");
  if (new Date(input.paymentDate).getTime() > Date.now() + 60_000) throw new Error("Payment date cannot be in the future.");
  const rows = state.schedule.filter((row) => row.loanId === loan._id).sort((a, b) => a.dueDate.localeCompare(b.dueDate) || a.installmentNumber - b.installmentNumber);
  const allocated = allocatePayment(rows.map((row) => ({ installmentNumber: row.installmentNumber, dueDate: new Date(row.dueDate), dueAmount: row.dueAmount, paidAmount: row.paidAmount })), input.amount, new Date(input.paymentDate));
  const balance = outstandingBalance(allocated);
  for (let index = 0; index < rows.length; index++) Object.assign(rows[index], { paidAmount: allocated[index].paidAmount, remainingAmount: allocated[index].remainingAmount, status: allocated[index].status });
  const payment: Payment = { _id: uniqueId("payment"), paymentId: uniqueId("PAY"), idempotencyKey: input.idempotencyKey, loanId: loan._id, vendorId: loan.vendorId, amount: input.amount, remainingBalance: balance, paymentDate: new Date(input.paymentDate).toISOString(), paymentMethod: input.paymentMethod, transactionReference: input.transactionReference, recordedBy: input.recordedBy, createdAt: new Date().toISOString() };
  loan.totalAmountPaid += input.amount; loan.outstandingAmount = balance; loan.status = balance === 0 ? "completed" : allocated.some((row) => row.status === "overdue") ? "overdue" : "active";
  state.payments.unshift(payment); state.audit.unshift(audit("payment.recorded", "Payment", payment._id));
  if (loan.status === "completed") state.audit.unshift(audit("loan.completed", "Loan", loan._id));
  writeLocalState(state); return { payment, remainingLoanBalance: balance, duplicate: false };
}

function dueStatus(row: ScheduleRow, todayKey: string): ScheduleRow["status"] {
  if (row.remainingAmount === 0) return "paid";
  if (row.paidAmount > 0) return "partial";
  return row.dueDate.slice(0, 10) < todayKey ? "overdue" : "pending";
}
export function buildAppData(user: User): DataView {
  const state = readLocalState(); const todayKey = today();
  const vendorById = new Map(state.vendors.map((item) => [item._id, item]));
  const loanById = new Map(state.loans.map((item) => [item._id, item]));
  const activeLoans = state.loans.filter((loan) => loan.status !== "cancelled");
  const joinedLoans = activeLoans.map((loan) => ({ ...loan, status: loan.status === "active" && state.schedule.some((row) => row.loanId === loan._id && row.remainingAmount > 0 && row.dueDate.slice(0, 10) < todayKey) ? "overdue" as const : loan.status, vendorId: vendorById.get(loan.vendorId)! }));
  const joinedPayments = state.payments.map((payment) => ({ ...payment, vendorId: vendorById.get(payment.vendorId)!, loanId: { _id: payment.loanId, loanId: loanById.get(payment.loanId)?.loanId ?? payment.loanId } })).sort((a, b) => b.paymentDate.localeCompare(a.paymentDate));
  const joinedSchedule = state.schedule.map((row) => ({ ...row, status: dueStatus(row, todayKey), vendorId: vendorById.get(row.vendorId)!, loanId: { _id: row.loanId, loanId: loanById.get(row.loanId)?.loanId ?? row.loanId, repaymentFrequency: loanById.get(row.loanId)?.repaymentFrequency ?? "daily" } })).sort((a, b) => a.dueDate.localeCompare(b.dueDate) || a.installmentNumber - b.installmentNumber);
  const vendors = state.vendors.map((vendor) => { const loans = activeLoans.filter((loan) => loan.vendorId === vendor._id); return { ...vendor, loans: loans.length, outstandingAmount: loans.reduce((sum, loan) => sum + loan.outstandingAmount, 0) }; });
  const overdue = joinedSchedule.filter((row) => row.status === "overdue");
  const upcoming = joinedSchedule.filter((row) => (row.status === "pending" || row.status === "partial") && row.dueDate.slice(0, 10) >= todayKey).slice(0, 8);
  const weekStart = new Date(); weekStart.setDate(weekStart.getDate() - ((weekStart.getDay() + 6) % 7)); weekStart.setHours(0, 0, 0, 0);
  const monthStart = new Date(new Date().getFullYear(), new Date().getMonth(), 1);
  const totalCollected = state.payments.reduce((sum, payment) => sum + payment.amount, 0);
  const stats = {
    totalVendors: state.vendors.length,
    activeLoans: activeLoans.filter((loan) => loan.status === "active" || loan.status === "overdue").length,
    totalLoans: activeLoans.length,
    totalDisbursed: activeLoans.reduce((sum, loan) => sum + loan.principalAmount, 0),
    totalCollected,
    outstanding: activeLoans.reduce((sum, loan) => sum + loan.outstandingAmount, 0),
    overdueAmount: overdue.reduce((sum, row) => sum + row.remainingAmount, 0),
    overdueVendors: new Set(overdue.map((row) => row.vendorId._id)).size,
    today: state.payments.filter((payment) => payment.paymentDate.slice(0, 10) === todayKey).reduce((sum, payment) => sum + payment.amount, 0),
    week: state.payments.filter((payment) => new Date(payment.paymentDate) >= weekStart).reduce((sum, payment) => sum + payment.amount, 0),
    month: state.payments.filter((payment) => new Date(payment.paymentDate) >= monthStart).reduce((sum, payment) => sum + payment.amount, 0),
  };
  const byVendor = new Map<string, { name: string; code: string; total: number }>();
  for (const payment of joinedPayments) { const id = payment.vendorId._id; const item = byVendor.get(id) ?? { name: payment.vendorId.fullName, code: payment.vendorId.vendorCode, total: 0 }; item.total += payment.amount; byVendor.set(id, item); }
  const vendor = user.vendorId ? vendorById.get(user.vendorId) : undefined;
  const ownLoanIds = new Set(state.loans.filter((loan) => loan.vendorId === user.vendorId).map((loan) => loan._id));
  const me = vendor ? { vendor, loans: state.loans.filter((loan) => loan.vendorId === vendor._id && loan.status !== "cancelled"), schedule: joinedSchedule.filter((row) => row.vendorId._id === vendor._id), payments: joinedPayments.filter((payment) => payment.vendorId._id === vendor._id) } : undefined;
  const visibleSchedule = user.role === "admin" ? joinedSchedule : joinedSchedule.filter((row) => ownLoanIds.has(row.loanId._id));
  const visiblePayments = user.role === "admin" ? joinedPayments : joinedPayments.filter((payment) => payment.vendorId._id === user.vendorId);
  return {
    vendors: user.role === "admin" ? vendors : [], loans: user.role === "admin" ? joinedLoans : me?.loans.map((loan) => ({ ...loan, vendorId: vendor! })) ?? [], payments: visiblePayments, schedule: visibleSchedule,
    dashboard: { stats, upcoming, overdue, recent: joinedPayments.slice(0, 8) },
    reports: { totals: { loansIssued: activeLoans.length, amountDisbursed: stats.totalDisbursed, collections: totalCollected, outstanding: stats.outstanding, overdueAmount: stats.overdueAmount }, byVendor: [...byVendor.values()].sort((a, b) => b.total - a.total), payments: joinedPayments, overdue },
    me,
  };
}
export function getLocalVendorProfile(id: string) {
  const state = readLocalState(); const vendor = state.vendors.find((item) => item._id === id);
  if (!vendor) throw new Error("Vendor not found.");
  const view = buildAppData({ id: "admin", name: "Saathi Administrator", role: "admin" });
  return { vendor, loans: view.loans.filter((loan) => loan.vendorId._id === id), payments: view.payments.filter((payment) => payment.vendorId._id === id), schedule: view.schedule.filter((row) => row.vendorId._id === id) };
}
export function buildNotifications(user: User) {
  const view = buildAppData(user); const now = new Date(); const todayKey = today();
  const tomorrow = new Date(); tomorrow.setDate(tomorrow.getDate() + 1); const tomorrowKey = tomorrow.toISOString().slice(0, 10);
  const notifications = [
    ...view.schedule.filter((row) => row.status === "overdue").map((row) => ({ id: `overdue-${row._id}`, type: "overdue", title: "Repayment overdue", message: `${row.vendorId.fullName} · ${row.loanId.loanId} has ${formatINR(row.remainingAmount)} outstanding.`, createdAt: row.dueDate })),
    ...view.schedule.filter((row) => row.status !== "paid" && row.dueDate.slice(0, 10) === todayKey).map((row) => ({ id: `today-${row._id}`, type: "due_today", title: "Repayment due today", message: `${row.vendorId.fullName} · instalment ${row.installmentNumber}.`, createdAt: row.dueDate })),
    ...view.schedule.filter((row) => row.status !== "paid" && row.dueDate.slice(0, 10) === tomorrowKey).map((row) => ({ id: `tomorrow-${row._id}`, type: "due_tomorrow", title: "Repayment due tomorrow", message: `${row.vendorId.fullName} · instalment ${row.installmentNumber}.`, createdAt: row.dueDate })),
    ...view.payments.slice(0, 8).map((payment) => ({ id: `payment-${payment._id}`, type: "payment_recorded", title: "Payment successfully recorded", message: `${payment.vendorId.fullName} · ${payment.paymentId}.`, createdAt: payment.createdAt })),
    ...readLocalState().loans.filter((loan) => loan.status === "completed").map((loan) => ({ id: `completed-${loan._id}`, type: "loan_completed", title: "Loan fully repaid", message: `${view.vendors.find((item) => item._id === loan.vendorId)?.fullName ?? "Loan"} · ${loan.loanId}.`, createdAt: loan.createdAt })),
  ];
  return notifications.sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()).slice(0, 30);
}
export function createCollectionsCsv(payments: DataView["payments"]) {
  const rows = [["Payment ID", "Date", "Vendor", "Vendor ID", "Loan ID", "Amount (INR)", "Method", "Reference"], ...payments.map((payment) => [payment.paymentId, payment.paymentDate.slice(0, 10), payment.vendorId.fullName, payment.vendorId.vendorCode, payment.loanId.loanId, (payment.amount / 100).toFixed(2), payment.paymentMethod, payment.transactionReference ?? ""])];
  return rows.map((row) => row.map((cell) => `"${String(cell).replaceAll('"', '""')}"`).join(",")).join("\r\n");
}
