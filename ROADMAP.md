# Local demo implementation

## Included
- Next.js App Router, TypeScript, Tailwind, Radix-based dialogs and Lucide icons.
- localStorage data store with fictional demo records, vendors, loans, instalment schedules, payments, accounts, and a lightweight local audit trail.
- Demo role selection for admin and vendor; the selected session and credentials are stored in browser storage.
- Vendor CRUD, flat/reducing loan calculations, daily/weekly/monthly schedules, paise-safe partial payments, receipts, dashboard totals, notifications and CSV export.
- Reset-to-sample-data control and tests for calculations and local-storage workflows.

## Explicit limitations
- No server API, database, encryption, real authentication, access control, backup, or cross-device synchronization is present.
- localStorage and its plain-text dummy passwords can be inspected or modified by the browser user and may be exposed by an XSS vulnerability. Role-based screens are for demo navigation only; they are not authorization.
- Do not store real personal/business/payment data or use the app to administer actual lending. A production version needs a properly secured backend, database, actual authentication, audit controls, backups, and legal/compliance review through an appropriately authorized lending structure.
