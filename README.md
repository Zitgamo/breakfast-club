# Breakfast Club

Privacy-first breakfast campaign. Public participation stores only a random browser UUID and the selected fulfilment option. No name, phone, email, address, or account is requested from customers.

## Included

- Responsive landing page, anonymous interest signup and 7:30 preference poll.
- Aggregate-only public counters; individual registrations remain private.
- Configurable campaign threshold, default 10.
- Admin and restaurant roles, agreed-offer publication, one-time Breakfast Pass issuance and redemption.
- Anonymous pass self-claim: a customer retrieves a pass on the same browser that registered interest, without giving contact details.
- Single GitHub Pages deployment workflow: `.github/workflows/deploy.yml`.

## Supabase setup

1. Create a Supabase project.
2. For a new project, run the complete `supabase/schema.sql` in SQL Editor.
3. For an existing project that already ran `schema.sql`, `upgrade-v2.sql`, and `upgrade-v3.sql`, run `supabase/upgrade-v4.sql` once. It is additive/idempotent for the new structures and does not drop tables or delete existing rows.
4. In Project Settings → API, copy the Project URL and anon/publishable key into `config.js`. The publishable key is intended for browser use. Never put a service-role/secret key in this repository.
5. In Authentication → Users, create operator accounts, then grant roles using their auth UUIDs:

```sql
insert into public.app_users (user_id, role) values
  ('ADMIN_AUTH_USER_UUID', 'admin'),
  ('RESTAURANT_AUTH_USER_UUID', 'restaurant');
```

6. GitHub Pages deploys from the repository root on pushes to `main`. Keep Pages source set to GitHub Actions.

## Campaign flow

1. Visitors register anonymously. The database accepts one signup per browser token.
2. The default threshold is 10. Admin can change it in Supabase:

```sql
update public.campaign_settings set interest_target = 15 where id = 1;
```

3. Once the threshold is reached, admin can move the campaign to negotiation. Only after the restaurant confirms actual terms should the stage be set to confirmed.
4. Admin selects an existing anonymous signup in the dashboard and issues its pass.
5. The customer opens the same browser/device used to register and taps “Kiểm tra / nhận Breakfast Pass”. The pass is returned only for that browser token and only while the campaign is confirmed. No contact data is collected.
6. Restaurant redeems the code once. Customers pay the restaurant directly; this MVP does not collect payments.

## Abuse prevention: what it does and does not do

The v4 SQL applies server-side database rate limits: at most 8 changed signup/poll writes per visitor UUID per hour, plus global ceilings of 80 signup writes and 160 poll writes per hour. Rate-limit accounting is atomic across concurrent requests. Existing signup rows and poll votes are retained.

**This reduces** repeated writes from a single stored browser token, accidental rapid toggling, and high-volume bursts; global ceilings also cap how many writes can enter the campaign in an hour even when an attacker rotates UUIDs.

**This does not prove one human equals one vote.** A determined attacker can generate fresh UUIDs and consume the global allowance, or wait for the window to roll over. Because this privacy-first design does not store IP addresses or require identity, database-only limits cannot reliably identify a person or distinguish a household sharing a network. A global cap can also temporarily throttle legitimate visitors during a sudden traffic spike.

For a public campaign where the 10-person threshold drives a real commercial decision, add Cloudflare Turnstile (or another challenge) verified server-side by a Supabase Edge Function before accepting writes. Do not trust a client-side “captcha passed” flag. Turnstile raises the cost of scripted abuse but is not perfect proof of unique humans and may still be bypassed by sophisticated automation or human-solving services. Do not treat raw interest count as audited unique people.

## Privacy and security

- No customer name, phone, email, street address, or account is collected during interest registration.
- Public users can read aggregate counters only; RLS blocks direct table access.
- A random browser token acts as a bearer capability for self-claiming a pass. Anyone who copies that token could claim the associated pass; protect local browser storage and do not expose tokens in URLs or logs.
- Operator actions require Supabase Auth and server-side role checks.
- Pass redemption is atomic and one-time.
- Never put a service-role key in frontend code.
- Do not ask for contact/delivery details unless the customer later chooses to place a real order and the restaurant requires the minimum details to fulfil it.

## Preview mode

If Supabase URL/key are absent, the page uses local browser-only preview data. Preview counts are not shared and must not be used as real demand.

## Migrations

- New project: run `supabase/schema.sql` once.
- Existing project already on v1–v3: run `supabase/upgrade-v4.sql` once.
- v4 adds rate-limit event storage, configurable `interest_target`, and visitor-token pass claiming. It does not drop tables or delete existing data.

## v5 operations/test markers

After v4, apply `supabase/migrations/20261201000100_ops_test_markers.sql`. It adds an `is_test` flag to signup and poll rows, excludes flagged test rows from public aggregates and pass-issuance choices, and pins SECURITY DEFINER function search paths. It is additive and does not delete or rewrite existing customer rows. Test records remain in the database with `is_test=true`.
