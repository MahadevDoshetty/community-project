import type { Metadata } from "next";
import "./globals.css";
export const metadata: Metadata = { title: "Saathi — Loan & repayment tracker", description: "A simple, reliable microloan administration and repayment tracker." };
export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) { return <html lang="en"><body>{children}</body></html>; }
