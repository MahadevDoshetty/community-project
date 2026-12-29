# Saathi — Local Loan & Repayment Tracker

A local workspace for managing small vendor loans and repayments. It includes vendor profiles, loan creation and schedules, collections, receipts, reports, and separate administrator/vendor views.

## Start the app

Requires Node.js 20.9+ and npm:

```sh
npm install
npm run dev
```

Open `http://localhost:3000`. No external database or `.env` setup is needed. The server automatically creates `data/saathi.json` on first API use and writes vendor, loan, schedule, payment, and audit records there.

## Initial account credentials

| Account | Login ID | Password |
| --- | --- | --- |
| Administrator | `admin` | `Saathi@2026` |
| Lakshmi Devi | `lakshmi` | `Lakshmi@2026` |
| Ramesh Kumar | `ramesh` | `Ramesh@2026` |

The login IDs and passwords are held in **server memory**, not in the JSON file. Newly registered vendors receive a generated login ID (their mobile number) and initial password in the confirmation message. Accounts and password changes created during a server run are temporary; restarting the server clears in-memory sessions and new account passwords. Existing vendor logins are re-created from vendor records at startup; newly created vendors use their mobile number and `Vendor@2026` after a restart.

## Storage and security

- Business records are stored in the local JSON file `data/saathi.json`; back up that file to preserve records.
- Login accounts and active sessions are kept in process memory. This is a single-server local setup; it is not suitable for multi-user or multi-server hosting.
- This is basic local authentication, not production-grade security. Do not expose it to the public internet or use it with real customer/financial data. Before real lending operations, use a secured backend and an appropriately authorized lending structure.
- Passwords are plain text in server memory. Protect the development machine and do not commit personal information from the JSON file.

## Adding loans

Administrators can open **Loans → Create loan** and select an active vendor. Vendors can open **My loans → Add loan**; that form is bound to their own vendor profile and the API rejects attempts to create a loan for another vendor. Enter the principal, interest method/rate, frequency, dates, and number of instalments. The form previews the calculated repayment total and schedule before saving the loan and instalments to the JSON file.

## Tests and checks

- `npm test` runs finance and local data tests.
- `npm run lint`
- `npx tsc --noEmit`
- `npm run build`

See [ROADMAP.md](ROADMAP.md) for scope and limitations.
