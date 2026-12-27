import test from "node:test";
import assert from "node:assert/strict";
import { authenticateLocal, buildAppData, createCollectionsCsv, createLocalLoan, createLocalVendor, readLocalState, recordLocalPayment } from "./local-store";

class MemoryStorage implements Storage {
  private values = new Map<string, string>();
  get length() { return this.values.size; }
  clear() { this.values.clear(); }
  getItem(key: string) { return this.values.get(key) ?? null; }
  key(index: number) { return [...this.values.keys()][index] ?? null; }
  removeItem(key: string) { this.values.delete(key); }
  setItem(key: string, value: string) { this.values.set(key, String(value)); }
}

test("localStorage demo auth, vendors, loans and partial payments persist in browser storage", () => {
  const localStorage = new MemoryStorage();
  Object.defineProperty(globalThis, "window", { configurable: true, value: { localStorage } });

  const seeded = readLocalState();
  assert.equal(seeded.vendors.length, 2);
  const admin = authenticateLocal("9000000000", "admin123");
  assert.equal(admin?.role, "admin");
  assert.equal(authenticateLocal("9000000000", "wrong"), null);

  const createdVendor = createLocalVendor({ fullName: "Demo Vendor", mobile: "9890000003", businessName: "Demo Tea Shop", businessCategory: "Food & beverage", address: "Main Road", district: "Mysuru", pinCode: "570001", status: "active" });
  assert.match(createdVendor.temporaryPassword, /^Vendor-/);
  const vendorUser = authenticateLocal("9890000003", createdVendor.temporaryPassword);
  assert.equal(vendorUser?.vendorId, createdVendor.vendor._id);

  const today = new Date().toISOString().slice(0, 10);
  const { loan, schedule } = createLocalLoan({ vendorId: createdVendor.vendor._id, principalAmount: 1_000_000, interestRateBps: 1000, interestType: "flat", repaymentFrequency: "daily", numberOfInstallments: 3, startDate: `${today}T00:00:00.000Z`, firstRepaymentDate: `${today}T00:00:00.000Z` });
  assert.equal(loan.totalRepayment, 1_100_000);
  assert.equal(schedule.reduce((sum, row) => sum + row.dueAmount, 0), loan.totalRepayment);

  const paymentInput = { loanId: loan._id, amount: 10_000, paymentDate: `${today}T00:00:00.000Z`, paymentMethod: "cash" as const, idempotencyKey: "test-payment-key-1", recordedBy: admin!.name };
  const paymentResult = recordLocalPayment(paymentInput);
  assert.equal(paymentResult.remainingLoanBalance, 1_090_000);
  assert.equal(recordLocalPayment(paymentInput).duplicate, true);

  const refreshed = readLocalState();
  assert.equal(refreshed.payments.filter((payment) => payment.idempotencyKey === paymentInput.idempotencyKey).length, 1);
  const vendorData = buildAppData(vendorUser!);
  assert.equal(vendorData.me?.loans.length, 1);
  assert.equal(vendorData.me?.payments[0].amount, 10_000);
  assert.equal(vendorData.me?.schedule[0].status, "partial");
  assert.match(createCollectionsCsv(vendorData.me!.payments), /PAY-/);
});
