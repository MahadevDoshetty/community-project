# Saathi — Browser-only Microloan Demo

A mobile-first microloan and repayment tracker demo for Indian vendors. There is **no server database or backend API**. Vendors, loans, schedules, payments, demo accounts, and the signed-in user are stored in the current browser's `localStorage`.

## Run locally

Requires Node.js 20.9+ and npm. Install and start the app:

```sh
npm install
npm run dev
```

Open `http://localhost:3000`. No `.env` file, database service, seed command, or secrets are required. Fictional sample vendors and loans are created automatically on first use.

## Demo sign-in

- Admin: mobile `9000000000`, password `admin123`
- Vendor: mobile `9890000001`, password `vendor123`
- Second vendor: mobile `9890000002`, password `vendor123`

New vendors receive a generated demo password in the confirmation message. The password-change screen modifies the locally stored demo credentials.

## Storage and security warning

This is a prototype only. Demo authentication is a local account lookup, not real authentication. Passwords and financial records are stored as readable browser-local data; localStorage is not encrypted, is editable by the user, is not protected from XSS, and does not sync across devices. Clearing site data deletes the workspace. **Do not use real personal, vendor, or financial data and do not use this build for lending operations.** Use an appropriately authorized lending structure and a production backend before any real-world use.

The Settings screen includes an explicit warning and a reset-to-sample-data action. Reports export directly from the browser as CSV. All money calculations use integer paise; schedules and repayment allocation use the shared financial utility.

## Validation

- `npm test` runs finance and local-storage workflow tests.
- `npm run lint`, `npx tsc --noEmit`, and `npm run build` validate the application.

See [ROADMAP.md](ROADMAP.md) for feature scope and limitations.
