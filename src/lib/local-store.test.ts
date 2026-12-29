import test from "node:test";
import assert from "node:assert/strict";
import { buildAppDataFromState, createCollectionsCsv, createLoanInState, createVendorInState, recordPaymentInState, seedInitialState } from "./local-store";

test("JSON domain mutations create vendors, schedule loans, and allocate partial payments", () => {
  const state = seedInitialState();
  const admin = { id: "admin", name: "Saathi Administrator", role: "admin" as const };
  assert.equal(state.vendors.length, 2);
  const vendor = createVendorInState(state, { fullName: "Asha Rao", mobile: "9890000003", businessName: "Asha Tea Stall", businessCategory: "Food & beverage", address: "Main Road", district: "Mysuru", pinCode: "570001", status: "active" });
  assert.equal(vendor.fullName, "Asha Rao");

  const today = new Date().toISOString().slice(0, 10);
  const { loan, schedule } = createLoanInState(state, { vendorId: vendor._id, principalAmount: 1_000_000, interestRateBps: 1000, interestType: "flat", repaymentFrequency: "daily", numberOfInstallments: 3, startDate: `${today}T00:00:00.000Z`, firstRepaymentDate: `${today}T00:00:00.000Z` });
  assert.equal(loan.totalRepayment, 1_100_000);
  assert.equal(schedule.reduce((sum, row) => sum + row.dueAmount, 0), loan.totalRepayment);

  const paymentInput = { loanId: loan._id, amount: 10_000, paymentDate: `${today}T00:00:00.000Z`, paymentMethod: "cash" as const, idempotencyKey: "payment-unique-test-key", recordedBy: admin.name };
  const paymentResult = recordPaymentInState(state, paymentInput);
  assert.equal(paymentResult.remainingLoanBalance, 1_090_000);
  assert.equal(recordPaymentInState(state, paymentInput).duplicate, true);

  const vendorUser = { id: vendor.mobile, name: vendor.fullName, role: "vendor" as const, vendorId: vendor._id };
  const vendorData = buildAppDataFromState(vendorUser, state);
  assert.equal(vendorData.me?.loans.length, 1);
  assert.equal(vendorData.me?.payments[0].amount, 10_000);
  assert.equal(vendorData.me?.schedule[0].status, "partial");
  assert.match(createCollectionsCsv(vendorData.me!.payments), /PAY-/);
});
