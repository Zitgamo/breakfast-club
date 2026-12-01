# Breakfast Club

Breakfast Club connects people who share the same local food need with a nearby restaurant. It does not sell food, accept orders, collect money, buy inventory, deliver meals, or manage the transaction. Customers and restaurants decide directly whether to proceed and on what terms.

## Current pilot

- First campaign: breakfast phở, with a default threshold of 10 anonymous interest signals.
- Community suggestions for dishes and a one-device/one-vote poll for the following day.
- A seven-day proposed menu board. Every initial menu item is marked as proposed, not as a confirmed restaurant offering.
- Menu status can be updated by an admin only after checking with the restaurant: proposed, available, sold out, or weekend-only.
- A 7:30 AM community poll measures whether that is a useful time to aggregate demand. It is not an order deadline or delivery promise.
- Public participation stores a random browser UUID and limited preference/dish data. No name, phone, email, address, payment details, or customer account is requested.
- Public views expose aggregate counts and menu ideas, not visitor tokens or individual records.

## Supabase setup

1. Create a Supabase project.
2. For a new project, run `supabase/schema.sql` in SQL Editor.
3. Apply migrations in order:
   - `supabase/migrations/20261201140542_ops_test_markers.sql`
   - `supabase/migrations/20261201180000_community_menu_feedback.sql`
   - `supabase/migrations/20261201183000_menu_rolling_fallback.sql`
   - `supabase/migrations/20261201184500_attribute_initial_dish_feedback.sql`
   - `supabase/migrations/20261201190000_menu_partial_week_preservation.sql`
   - `supabase/migrations/20261201191500_validate_menu_status_updates.sql`
5. For an existing project already running v1-v4, apply the migration files above in timestamp order. They are additive and do not delete existing signups or poll votes.
5. In Project Settings → API, put the Project URL and anon/publishable key in `config.js`. Never put a service-role/secret key in this repository.
6. GitHub Pages deploys from the repository root on pushes to `main`. Keep Pages source set to GitHub Actions.

## Community flow

1. A visitor leaves an anonymous interest signal for the current dish and indicates whether they can visit the restaurant or would be interested if the restaurant offers delivery.
2. Members suggest additional dishes and vote for the next day's dish. The same browser can change its vote; one vote per visitor token is stored per vote date.
3. The weekly menu is a community proposal board. It does not mean a restaurant sells those dishes on those days.
4. When the interest target is reached, the admin can connect the interested group with a restaurant. The group and restaurant talk directly and decide whether to transact.
5. Admins update menu availability only after checking with the restaurant. Historical menu entries show only items whose availability status was confirmed/updated.

## What Breakfast Club does not do

- It does not accept food orders or act as a seller.
- It does not collect payments or deposits.
- It does not buy or hold inventory.
- It does not arrange or perform delivery.
- It does not guarantee restaurant availability, menu, price, or service time.
- It does not handle refunds, order disputes, or food-quality claims.

The restaurant and each customer are responsible for their own direct discussion and any transaction they choose to make.

## Abuse prevention and limitations

The v4 SQL applies server-side rate limits to public writes: at most 8 changed writes per visitor UUID per hour, plus global ceilings. Suggestion submissions and dish votes use the existing poll-write limit. Rate-limit accounting is atomic across concurrent requests.

These limits reduce accidental rapid toggling and simple bursts. They do not prove one browser token equals one human. A determined attacker can create new tokens, and shared devices may represent multiple people. Do not treat raw interest or vote counts as audited unique people.

## Privacy and security

- Public users cannot read application tables directly; RLS is enabled and public interaction goes through narrow RPC functions.
- The browser token is a random UUID stored locally. Do not put it in URLs or logs.
- Operator/admin actions require Supabase Auth and server-side role checks.
- Never put a service-role key in frontend code.
- Do not ask customers for contact details merely to register interest.

## Preview mode

If Supabase URL/key are absent, the site uses local browser-only preview data. Preview suggestions, votes and counters are not shared and must not be presented as real community demand.

## Legacy functionality

Earlier MVP versions included Breakfast Pass issuance/redemption and a restaurant desk. Those database objects and some operator code are retained for backward compatibility during the pilot, but they are not part of the current public Breakfast Club proposition. Do not use them to represent a live ordering or delivery service.
