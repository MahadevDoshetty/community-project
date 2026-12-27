export type Frequency = "daily" | "weekly" | "monthly";
export type InterestType = "flat" | "reducing";
export type InstallmentInput = { installmentNumber: number; dueDate: Date; dueAmount: number; paidAmount?: number };
export type CalculatedInstallment = InstallmentInput & { paidAmount: number; remainingAmount: number; status: "paid" | "partial" | "pending" | "overdue" };

function assertMoney(value: number, label: string) {
  if (!Number.isSafeInteger(value) || value < 0) throw new Error(`${label} must be a non-negative integer number of paise`);
}
function roundedRatio(numerator: bigint, denominator: bigint) {
  return Number((numerator + denominator / 2n) / denominator);
}
export function addFrequency(date: Date, frequency: Frequency, count: number) {
  const next = new Date(date);
  if (frequency === "daily") next.setUTCDate(next.getUTCDate() + count);
  else if (frequency === "weekly") next.setUTCDate(next.getUTCDate() + 7 * count);
  else {
    const day = next.getUTCDate();
    next.setUTCDate(1);
    next.setUTCMonth(next.getUTCMonth() + count);
    const lastDay = new Date(Date.UTC(next.getUTCFullYear(), next.getUTCMonth() + 1, 0)).getUTCDate();
    next.setUTCDate(Math.min(day, lastDay));
  }
  return next;
}

/** rateBps is basis points (10% = 1000). All monetary values are integer paise. */
export function calculateLoan(principal: number, rateBps: number, interestType: InterestType, count: number) {
  assertMoney(principal, "Principal");
  if (principal === 0 || !Number.isSafeInteger(rateBps) || rateBps < 0 || !Number.isInteger(count) || count < 1 || count > 5000) throw new Error("Invalid loan terms");
  let totalRepayment: number;
  if (interestType === "flat") {
    const interest = roundedRatio(BigInt(principal) * BigInt(rateBps), 10000n);
    totalRepayment = principal + interest;
  } else {
    const periodInterest = (balance: number) => roundedRatio(BigInt(balance) * BigInt(rateBps), 10000n);
    let low = Math.ceil(principal / count);
    let high = principal + roundedRatio(BigInt(principal) * BigInt(rateBps) * BigInt(count), 10000n) + 1;
    const closes = (installment: number) => {
      let balance = principal;
      for (let i = 0; i < count && balance > 0; i++) balance = Math.max(0, balance + periodInterest(balance) - installment);
      return balance === 0;
    };
    while (low < high) {
      const mid = Math.floor((low + high) / 2);
      if (closes(mid)) high = mid; else low = mid + 1;
    }
    let balance = principal;
    let paid = 0;
    for (let i = 0; i < count && balance > 0; i++) {
      const due = Math.min(balance + periodInterest(balance), low);
      paid += due;
      balance = Math.max(0, balance + periodInterest(balance) - due);
    }
    totalRepayment = paid;
  }
  const baseInstallment = Math.floor(totalRepayment / count);
  const installments = Array.from({ length: count }, (_, index) => index === count - 1 ? totalRepayment - baseInstallment * (count - 1) : baseInstallment);
  return { principalAmount: principal, totalInterest: totalRepayment - principal, totalRepayment, installmentAmount: baseInstallment, installments };
}

export function generateSchedule(firstDate: Date, frequency: Frequency, amounts: number[]): InstallmentInput[] {
  if (amounts.length < 1) throw new Error("At least one instalment is required");
  return amounts.map((dueAmount, index) => ({ installmentNumber: index + 1, dueDate: addFrequency(firstDate, frequency, index), dueAmount }));
}

export function allocatePayment<T extends InstallmentInput>(schedule: T[], amount: number, paymentDate = new Date()): CalculatedInstallment[] {
  assertMoney(amount, "Payment");
  if (amount === 0) throw new Error("Payment must be greater than zero");
  const remainingTotal = schedule.reduce((sum, row) => sum + row.dueAmount - (row.paidAmount ?? 0), 0);
  if (amount > remainingTotal) throw new Error("Payment exceeds the outstanding balance");
  let unallocated = amount;
  return schedule.map((row) => {
    const previousPaid = row.paidAmount ?? 0;
    const addition = Math.min(unallocated, row.dueAmount - previousPaid);
    unallocated -= addition;
    const paidAmount = previousPaid + addition;
    const remainingAmount = row.dueAmount - paidAmount;
    const overdueAt = new Date(row.dueDate);
    overdueAt.setUTCHours(23, 59, 59, 999);
    const status = remainingAmount === 0 ? "paid" : paidAmount > 0 ? "partial" : overdueAt < paymentDate ? "overdue" : "pending";
    return { ...row, paidAmount, remainingAmount, status };
  });
}

export function outstandingBalance(schedule: Array<{ dueAmount: number; paidAmount: number }>) {
  return schedule.reduce((sum, row) => sum + row.dueAmount - row.paidAmount, 0);
}
