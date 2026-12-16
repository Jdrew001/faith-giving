# Donation ledger

The read-only dashboard lives at `/give/admin/`. The public giving flow still starts at `/give/`.
The public API root now returns service status only. Donation reports still go to existing Admin recipients.

## Enabling access

1. Configure a separate six-digit SMS Verify service for administrators. Set
   `TWILIO_ADMIN_VERIFY_SERVICE_SID` in the API environment alongside the existing
   account SID and auth token. The service must differ from both donor Verify SID settings.
   Admin verification has no local-code fallback.
2. Apply both migrations before starting the updated API. The deployment pipeline
   compiles the migrations and runs them before the PM2 reload. Every account starts
   with `can_access_ledger = false`. Keep that default until the direct URL, HTTPS,
   API prefix and authorization checks have been verified.
3. Serve the packaged `admin/index.html` at `/give/admin/` with the existing
   `/give/` base for hashed assets. The production API uses `/giving-api/api/admin/`.
   Keep admin responses private and exclude search query strings from proxy access logs
   because searches can contain donor contact information.
4. Confirm the intended administrator's existing user UUID, Admin role and unique
   phone number before granting access. Use a US number with area code or a full
   international number with + and country code. An ambiguous match fails closed.

Use bound parameters for the approved user UUID. Grant access with the following statement.

```sql
UPDATE "user" u SET can_access_ledger = true
WHERE u.id = $1
  AND EXISTS (SELECT 1 FROM user_roles_role r WHERE r."userId" = u.id AND r."roleId" = 0)
RETURNING u.id;
```

Revoke access and remove existing sessions together.

```sql
BEGIN;
UPDATE "user" SET can_access_ledger = false WHERE id = $1;
DELETE FROM admin_session WHERE user_id = $1;
COMMIT;
```

The API checks the Admin role, access grant and phone binding on each protected request.
Sessions expire after 30 minutes without requests or eight hours total. Verify sign-out
and access denial with an authorized test account before broadening access. Monitor
verification failures, throttling, ledger errors and export counts. For rollback,
revoke access and restore the prior builds, retaining the additive columns and audit
records. Running the down migrations removes confirmed payment metadata and audit history.

## Reading the numbers

One gift occupies one row. Tithing and Offerings filters both include mixed gifts
with their full amounts. Search matches donor name, email, phone or fund. Summary
totals and CSV include all matching gifts, even beyond the current 50-row page.
The export queries the current database at download time. New gifts can arrive
between opening the page and exporting.

Total Donations includes donor-covered fees. Confirmed totals use the successful
payment amount in cents. The fee is the difference between that amount and the
recorded allocations. Earlier rows marked Calculated use the stored allocations,
the fee-covered flag and the checkout formula of 2.2% plus $0.30 per covered gift.
These estimates were not independently reconciled against Stripe. The receipt ID
is the internal giving UUID. The ledger covers saved gifts only. Exports contain
donor data and should be handled as private records.

## Donors directory

Open **Donors** at `/give/admin/#/donors`. The directory and profile use the
same admin grant, cookie and session limits as the ledger. No additional
migration is required. The API serves `GET /api/admin/donors?search=&page=1`
and `GET /api/admin/donors/:id` under the existing API base. Keep query
strings and donor identifiers out of request logs and analytics.

Each individual UUID with saved gifts has one row. Gifts without a matching
individual remain in All Donations only. The checkout saves gifts after
successful payment. There is no separate payment status history in these
tables. The directory uses the ledger's confirmed and calculated amounts.

Search by name, email, phone or fund. A fund match includes the donor's
entire giving history in the totals. The cards cover every matching donor
across all pages. Each page shows up to 50 donors in descending order of
last gift, with ties ordered by UUID. Opening a profile and returning in
the same session restores the search and page. Reloading drops this context.

A single gift earns **First-Time Donor**. At least two gifts with a positive
tithe earn **Recurring Tither**. All remaining donors are **Repeat Donor**.
These labels describe recorded activity and do not indicate a subscription.

The profile at `/give/admin/#/donors/:id` uses the same lifetime amounts.
Average gift includes covered fees. Fee coverage is the share of gifts
with the fee option selected. Distribution uses tithing plus offerings
before fees. The top fund is the largest sum of offering allocations,
with ties ordered by label and then fund ID.

## Local validation

Use Node 20 at the repository root. The integration suite uses loopback PostgreSQL
on port 5432, database `postgres`, with `DB_USER` and `DB_PASSWORD` from the local
environment or .env. It creates a random schema inside a transaction and rolls
it back. Only synthetic records and simulated verification are used.

```sh
LEDGER_TEST_POSTGRES=1 npx jest -c apps/faith-giving-api/jest.config.ts --runInBand
npx jest -c apps/faith-giving-ui/jest.config.ts --runInBand
npx jest -c libs/faith-giving.service/jest.config.ts --runInBand
NX_DAEMON=false npx nx build faith-giving-api --configuration=production
NX_DAEMON=false npx nx build faith-giving-ui --configuration=production
node tools/package-admin-entry.mjs
node tools/serve-giving-smoke.mjs
```

In another terminal, run the browser scenarios. The admin script blocks external
traffic and simulates API responses. Check for `Admin smoke passed` and inspect
the screenshots in `output/playwright/`.

```sh
playwright-cli --session fg-admin open about:blank --browser chrome
playwright-cli --session fg-admin run-code --filename tools/admin-browser-smoke.js
playwright-cli --session fg-admin close
bash tools/run-giving-browser-smoke.sh
```
