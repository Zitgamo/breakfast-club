# Breakfast Club — OPS Runbook

## Production
- Website: https://zitgamo.github.io/breakfast-club/
- Repository: https://github.com/Zitgamo/breakfast-club
- Production branch: `main`; deployment is GitHub Pages via Actions.
- Supabase URL and publishable key are public frontend config. Never commit service-role/secret keys.

## Operating rules
- Keep production changes on feature branches and use pull requests. CI must pass before merge.
- Never delete signup, vote, pass, or rate-limit records as an operational shortcut.
- Preview mode stores data only in the visitor browser. Preview totals are not real demand.
- Public reporting uses aggregate RPCs only; never export visitor tokens or signup rows.
- Threshold defaults to 10. Do not mark campaign confirmed until the restaurant agrees actual terms.

## Preview Mode diagnosis
1. Open DevTools → Console and Network.
2. Confirm `config.js` returns HTTP 200 and has the correct Supabase project URL and publishable key.
3. Confirm Supabase JS SDK loads from jsDelivr or fallback unpkg and exposes `window.supabase.createClient`.
4. Inspect `/rest/v1/rpc/get_interest_summary` and `get_order_time_poll`. HTTP 401/403 suggests key/grant/auth configuration; 404 suggests missing RPC/migration; CORS/network errors suggest project/network configuration.
5. Local preview registrations remain in that browser. Do not clear storage while investigating.
6. Never paste secrets into issues or chat. Only publishable key belongs in `config.js`.

## GitHub Actions
- CI: pull requests to main and pushes to main/ops branches; validates JavaScript, HTML markers, config safety and static website smoke test.
- Deploy: existing Pages workflow, only on push to main.
- Monitor: every 30 minutes and manual dispatch. Checks public site assets and aggregate RPCs. Opens/updates one `[OPS ALERT]` issue on failure and closes it after recovery.
- Daily report: 07:30 Vietnam time (00:30 UTC). Updates one fixed `[OPS REPORT]` issue with total interest, pickup, delivery, both 7:30 poll counts, stage and progress.
- Scheduled workflows can be delayed by GitHub Actions load; they are monitoring aids, not an SLA.

## Database backup
Manual-only and skips until both repository Actions secrets exist:
- `SUPABASE_DB_URL`: PostgreSQL connection string. Prefer a dedicated least-privilege database role.
- `BACKUP_ENCRYPTION_PASSPHRASE`: strong random passphrase to encrypt the dump before artifact upload.
- Run from Actions → Encrypted Supabase database backup → Run workflow → confirm checkbox.
- Uses `pg_dump --format=custom --no-owner --no-acl`; GPG AES-256 encryption; unencrypted dump removed.
- Artifact retention: 7 days. Keep passphrase in an approved password manager. Never upload unencrypted dumps.

### Restore
1. Download encrypted artifact from authenticated GitHub Actions run.
2. Decrypt locally: `gpg --decrypt --output breakfast-club.dump breakfast-club.dump.gpg`.
3. Restore into a separate staging project: `pg_restore --no-owner --no-acl --clean --if-exists --dbname "$STAGING_DATABASE_URL" breakfast-club.dump`.
4. Verify schema, row counts, RPC behavior, Auth dependencies and smoke tests.
5. Production restore requires explicit incident decision and a fresh pre-restore backup. Never test `--clean` on production.

## Incident response
1. Check latest Deploy, CI, Monitor and Daily report runs.
2. If assets fail, verify Pages deployment and last successful main commit.
3. If page shows Preview Mode, follow SDK/config/RPC checks above. Do not treat local preview as synchronized.
4. For RPC failures, inspect Supabase logs, function existence, grants and RLS through authorized Supabase access. Do not apply speculative SQL.
5. Record incident time, failing run URL, symptom and recovery commit in a GitHub Issue. Never include customer tokens or credentials.

## Known limitation
GitHub repository access does not reveal live Supabase database configuration, Auth settings, logs or backup state. Checked-in SQL is not proof every production migration has run.

## Production audit — 2026-12-01
- Supabase project is active/healthy on PostgreSQL 17.
- Seven public application tables exist; RLS is enabled on all seven.
- Direct table privileges for anon/authenticated are absent; no RLS policies exist by design. Data access is through narrow RPCs, not direct table APIs. Keep this model unless a deliberate policy-based access design replaces it.
- Baseline database was provisioned before migration tracking was enabled: before v5, the Supabase migration ledger was empty. Do not fabricate v1-v4 migration entries. v5 is the first tracked additive migration.
- One confirmed Auth user maps to one `app_users` admin role. No restaurant account is provisioned yet.
- Before test run: 0 real signups, 0 poll votes, 0 passes; no duplicate visitor tokens. After v5 smoke test: one signup and one poll row are retained with `is_test=true`; public aggregates and pass issuance exclude test signups.
- The v5 migration pins SECURITY DEFINER function search paths to `pg_catalog, public, extensions, pg_temp`. Public SECURITY DEFINER warnings remain because several RPCs are intentionally public (anonymous signup, poll, aggregate counts and token-based pass lookup); sensitive admin/restaurant operations validate `app_users.role` inside the function.
- Supabase Auth leaked-password protection is disabled. The available database connector cannot change this Auth setting; enable it in Supabase Auth password/security settings when convenient.
- Logs contain historical 400/401 auth/RPC attempts and PostgreSQL errors, including prior permission tests and audit-query errors. The current public aggregate RPC health check succeeds; inspect new failures by timestamp rather than treating the historical entries as active incidents.
- The scheduled health and report workflows were successfully exercised by a push to the temporary audit branch. The report issue is `[OPS REPORT] Breakfast Club — báo cáo hằng ngày`. The GitHub connector exposes read-only workflow-run inspection but not the workflow-dispatch POST endpoint; branch-push execution exercised the same jobs.


## Community-only model and v6 menu feedback

Breakfast Club's public proposition is a connector, not a food seller or fulfilment operator. Do not accept orders, payments, deposits, inventory, delivery jobs, refunds, or food-quality complaints. The customer and restaurant communicate and transact directly if they choose.

The 2026-12-01 Messenger feedback summary (captured in `CUSTOMER_INSIGHTS.md`) introduced:
- Seven-day proposed menu rotation: phở, bún bò, mì bò kho, bún riêu, cơm tấm, plus community-choice weekend slots.
- Anonymous dish suggestions and one vote per browser token for the following day.
- A 07:30 AM poll about the preferred time to aggregate interest. This is not an order deadline or delivery commitment.
- Menu availability states: proposed, restaurant-confirmed available, sold out, weekend-only, or community-choice.

Important operating rules:
- Every seeded menu day is marked proposed. Never present it as a restaurant-confirmed menu until the restaurant has actually confirmed it.
- The initial mì bò kho item is labeled as a member suggestion based on the owner's report of a Messenger conversation. It is not a signup or a vote.
- The other dishes are starter ideas, not verified restaurant availability.
- The menu history includes only days whose status was updated to available, sold out, or weekend-only.
- Public dish suggestions and votes store random browser UUIDs only. Do not collect or display the contributor's identity.
- Admin menu changes are performed in the authenticated admin panel using the `set_weekly_menu_day` RPC. Only mark availability after checking with the restaurant.

The legacy Breakfast Pass / redemption tables and UI code are retained for backward compatibility but are hidden from the current public proposition. Do not activate or promote them unless the product owner explicitly changes the connection-only model.
