import test from "node:test";
import assert from "node:assert/strict";
import { addFrequency, allocatePayment, calculateLoan, generateSchedule, outstandingBalance } from "./finance";

test("flat loan splits exact total into paise and adjusts final instalment", () => {
  const loan = calculateLoan(1_000_000, 1000, "flat", 3);
  assert.equal(loan.totalInterest, 100_000);
  assert.equal(loan.totalRepayment, 1_100_000);
  assert.deepEqual(loan.installments, [366_666, 366_666, 366_668]);
});
test("reducing loan amortizes and preserves exact schedule total", () => {
  const loan = calculateLoan(1_000_000, 1000, "reducing", 10);
  assert.ok(loan.totalInterest > 0);
  assert.equal(loan.installments.reduce((a, b) => a + b, 0), loan.totalRepayment);
});
test("partial payment is allocated to earliest outstanding instalment", () => {
  const due = new Date("2026-01-01T00:00:00Z");
  const schedule = generateSchedule(due, "daily", [20000, 20000]);
  const updated = allocatePayment(schedule, 10000, new Date("2026-01-01T12:00:00Z"));
  assert.equal(updated[0].status, "partial");
  assert.equal(updated[0].remainingAmount, 10000);
  assert.equal(updated[1].paidAmount, 0);
  assert.equal(outstandingBalance(updated), 30000);
});
test("overpayments are rejected instead of inflating the loan balance", () => {
  const schedule = generateSchedule(new Date("2026-01-01T00:00:00Z"), "weekly", [5000]);
  assert.throws(() => allocatePayment(schedule, 5001), /exceeds the outstanding balance/);
});
test("monthly schedule preserves month-end dates", () => {
  const januaryEnd = new Date("2024-01-31T00:00:00Z");
  assert.equal(addFrequency(januaryEnd, "monthly", 1).toISOString(), "2024-02-29T00:00:00.000Z");
  assert.equal(addFrequency(januaryEnd, "monthly", 2).toISOString(), "2024-03-31T00:00:00.000Z");
});
test("zero-interest reducing loan exactly preserves principal", () => {
  const loan = calculateLoan(12345, 0, "reducing", 7);
  assert.equal(loan.totalInterest, 0);
  assert.equal(loan.installments.reduce((sum, installment) => sum + installment, 0), 12345);
});
