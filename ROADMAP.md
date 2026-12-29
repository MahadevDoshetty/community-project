# Local workspace implementation

## Included
- Next.js App Router, TypeScript, Tailwind, Radix dialog primitives, and Lucide icons.
- Server API routes use in-memory account/password and session maps.
- Business records persist as JSON in `data/saathi.json`.
- Admin and vendor access, vendor management, admin-assigned and vendor-owned loan creation with schedule preview, partial payments, receipts, reports, notifications, and CSV export.
- Paise-safe financial calculations and tests for interest, schedule rounding, month-end dates, overpayment rejection, and JSON-backed workflows.

## Limitations
- In-memory accounts/sessions reset when the server restarts. Credentials are not hashed and this is not production-grade authentication.
- The JSON store is intended for one local Node process; it does not provide database transactions, cross-process locking, encryption, or multi-instance synchronization.
- Do not expose this local application publicly or store real customer/financial data. Real lending requires secured production infrastructure and an appropriately authorized lending structure.
