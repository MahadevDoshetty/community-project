import { NextRequest, NextResponse } from "next/server";
import { changeMemoryPassword, dataForUser, editVendor, listLoans, listPayments, listVendors, loginWithMemoryCredentials, logoutMemorySession, makeJsonCollectionsCsv, notificationsFor, paymentReceipt, saveLoan, savePayment, saveVendor, userFromRequest, vendorProfile } from "@/lib/json-db";
import type { User } from "@/lib/local-store";

const jsonError = (error: unknown) => {
  const message = error instanceof Error ? error.message : "Unable to complete request.";
  const status = /sign in again/i.test(message) ? 401 : message.includes("Administrator access") || message.includes("Vendor account required") ? 403 : /not found/i.test(message) ? 404 : 400;
  return NextResponse.json({ error: message }, { status });
};
async function body(request: NextRequest) { try { return await request.json() as Record<string, unknown>; } catch { throw new Error("Request body must be valid JSON."); } }
function requireUser(request: NextRequest): User {
  const user = userFromRequest(request);
  if (!user) throw new Error("Please sign in again to continue.");
  return user;
}
function vendorInput(data: Record<string, unknown>) {
  return { fullName: String(data.fullName ?? "").trim(), mobile: String(data.mobile ?? "").trim(), businessName: String(data.businessName ?? "").trim(), businessCategory: String(data.businessCategory ?? "").trim(), address: String(data.address ?? "").trim(), district: String(data.district ?? "").trim(), pinCode: String(data.pinCode ?? "").trim(), status: (data.status === "inactive" ? "inactive" : "active") as "active" | "inactive" };
}
function loanInput(data: Record<string, unknown>) {
  const number = (field: string) => Number(data[field]);
  const interestType = String(data.interestType);
  const frequency = String(data.repaymentFrequency);
  if (!(["flat", "reducing"].includes(interestType))) throw new Error("Choose an interest calculation method.");
  if (!(["daily", "weekly", "monthly"].includes(frequency))) throw new Error("Choose a repayment frequency.");
  const startDate = new Date(String(data.startDate)); const firstRepaymentDate = new Date(String(data.firstRepaymentDate));
  if (Number.isNaN(startDate.getTime()) || Number.isNaN(firstRepaymentDate.getTime())) throw new Error("Enter valid loan dates.");
  return { vendorId: String(data.vendorId ?? ""), principalAmount: number("principalAmount"), interestRateBps: number("interestRateBps"), interestType: interestType as "flat" | "reducing", repaymentFrequency: frequency as "daily" | "weekly" | "monthly", numberOfInstallments: number("numberOfInstallments"), startDate: startDate.toISOString(), firstRepaymentDate: firstRepaymentDate.toISOString(), notes: String(data.notes ?? "") || undefined };
}

async function dispatch(request: NextRequest, path: string[]) {
  const method = request.method;
  const route = path.join("/");
  if (route === "auth/login" && method === "POST") {
    const input = await body(request); const result = loginWithMemoryCredentials(String(input.loginId ?? ""), String(input.password ?? ""));
    if (!result) return NextResponse.json({ error: "Login ID or password is incorrect." }, { status: 401 });
    return NextResponse.json(result);
  }
  if (route === "auth/logout" && method === "POST") { logoutMemorySession(request); return NextResponse.json({ ok: true }); }
  if (route === "health" && method === "GET") return NextResponse.json({ ok: true, storage: "json-file", authentication: "in-memory" });
  const user = requireUser(request);
  if (route === "auth/session" && method === "GET") return NextResponse.json({ user });
  if (route === "auth/password" && method === "POST") {
    const input = await body(request); changeMemoryPassword(user, String(input.currentPassword ?? ""), String(input.newPassword ?? ""));
    return NextResponse.json({ ok: true });
  }
  if (route === "dashboard" && method === "GET") {
    if (user.role !== "admin") return NextResponse.json({ error: "Administrator access required." }, { status: 403 });
    return NextResponse.json(dataForUser(user).dashboard);
  }
  if (route === "me" && method === "GET") {
    if (user.role !== "vendor") return NextResponse.json({ error: "Vendor account required." }, { status: 403 });
    const view = dataForUser(user); return NextResponse.json(view.me ?? { vendor: null, loans: [], schedule: [], payments: [] });
  }
  if (route === "vendors" && method === "GET") return NextResponse.json(listVendors(user, request.nextUrl.searchParams.get("q") ?? ""));
  if (route === "vendors" && method === "POST") return NextResponse.json(saveVendor(user, vendorInput(await body(request))), { status: 201 });
  if (path[0] === "vendors" && path.length === 2 && method === "GET") return NextResponse.json(vendorProfile(user, path[1]));
  if (path[0] === "vendors" && path.length === 2 && method === "PUT") return NextResponse.json({ vendor: editVendor(user, path[1], vendorInput(await body(request))) });
  if (route === "loans" && method === "GET") return NextResponse.json(listLoans(user, request.nextUrl.searchParams.get("q") ?? ""));
  if (route === "loans" && method === "POST") return NextResponse.json(saveLoan(user, loanInput(await body(request))), { status: 201 });
  if (route === "repayments" && method === "GET") {
    const view = dataForUser(user); const status = request.nextUrl.searchParams.get("status"); const q = request.nextUrl.searchParams.get("q")?.toLowerCase() ?? "";
    return NextResponse.json({ schedule: view.schedule.filter((row) => (!status || status === "all" || status === "upcoming" && ["pending", "partial"].includes(row.status) || row.status === status) && [row.vendorId.fullName, row.vendorId.vendorCode, row.loanId.loanId].join(" ").toLowerCase().includes(q)) });
  }
  if (route === "payments" && method === "GET") return NextResponse.json(listPayments(user, request.nextUrl.searchParams.get("q") ?? ""));
  if (route === "payments" && method === "POST") {
    const input = await body(request);
    const date = new Date(String(input.paymentDate)); if (Number.isNaN(date.getTime())) throw new Error("Enter a valid payment date.");
    const methodName = String(input.paymentMethod);
    if (!["cash", "upi", "bank_transfer"].includes(methodName)) throw new Error("Choose a valid payment method.");
    return NextResponse.json(savePayment(user, { loanId: String(input.loanId ?? ""), amount: Number(input.amount), paymentDate: date.toISOString(), paymentMethod: methodName as "cash" | "upi" | "bank_transfer", transactionReference: String(input.transactionReference ?? "") || undefined, idempotencyKey: String(input.idempotencyKey ?? "") }), { status: 201 });
  }
  if (path[0] === "payments" && path.length === 2 && method === "GET") return NextResponse.json(paymentReceipt(user, path[1]));
  if (route === "reports" && method === "GET") {
    if (user.role !== "admin") return NextResponse.json({ error: "Administrator access required." }, { status: 403 });
    if (request.nextUrl.searchParams.get("format") === "csv") return new NextResponse(makeJsonCollectionsCsv(user), { headers: { "Content-Type": "text/csv; charset=utf-8", "Content-Disposition": "attachment; filename=saathi-collections.csv" } });
    return NextResponse.json(dataForUser(user).reports);
  }
  if (route === "notifications" && method === "GET") return NextResponse.json(notificationsFor(user));
  return NextResponse.json({ error: "Route not found." }, { status: 404 });
}

async function handler(request: NextRequest, context: { params: Promise<{ path: string[] }> }) {
  try { const { path } = await context.params; return await dispatch(request, path); }
  catch (error) { return jsonError(error); }
}
export const GET = handler;
export const POST = handler;
export const PUT = handler;
