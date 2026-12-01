# Breakfast Club

A privacy-first mobile MVP for the first campaign: phở buổi sáng.

## Included

- Responsive public landing page and anonymous interest registration.
- Only a random browser token and the fulfilment choice (pickup / delivery) are stored. No name, phone, email, address, or account is requested.
- Public aggregate counter; individual signup rows are never exposed.
- Admin dashboard to view demand and set campaign stage.
- One-time Breakfast Pass issuance, gated until the campaign is marked as agreed with the restaurant.
- Restaurant desk for one-time pass redemption.
- GitHub Pages workflow.

## Preview mode vs live mode

Until Supabase is configured, the site runs in preview mode. Signups are stored only in the current browser and are not shared with other visitors. Do not use preview counts to measure real demand.

## Enable shared signups and operations

1. Create a Supabase project.
2. In Supabase SQL Editor, run the complete file at supabase/schema.sql.
3. In Supabase Project Settings → API, copy the Project URL and anon / publishable key.
4. Add those values to config.js:

   window.BREAKFAST_CONFIG = {
     supabaseUrl: "https://YOUR-PROJECT.supabase.co",
     supabaseAnonKey: "YOUR_SUPABASE_ANON_OR_PUBLISHABLE_KEY"
   };

   The anon / publishable key is intended for browser use. Never put a service_role key in this repository.

5. In Supabase Authentication → Users, create an admin login and a restaurant login. Copy the UUID for each user.
6. Run this in Supabase SQL Editor, replacing the UUID placeholders:

   insert into public.app_users (user_id, role) values
     ('ADMIN_AUTH_USER_UUID', 'admin'),
     ('RESTAURANT_AUTH_USER_UUID', 'restaurant');

7. Commit the updated config.js to GitHub. The Pages workflow will publish the updated site.

## Campaign flow

1. Visitors register interest anonymously.
2. At 10 interests, the admin can set the campaign to “Đang thương lượng”.
3. Meet the restaurant and agree on actual terms. Only then set “Quán đã đồng ý”.
4. Admin issues an individual Breakfast Pass and sends its code to the customer.
5. Restaurant signs in and redeems the code. The database allows only one successful redemption.
6. Customers pay the restaurant directly. This MVP does not collect payments.

## Deploy

The workflow at .github/workflows/deploy.yml publishes the repository root to GitHub Pages on pushes to main. In repository Settings → Pages, select GitHub Actions as the source if it is not selected yet. Check the Actions tab for the deployment URL.

## Privacy and security

- Public users submit a random UUID and a fulfilment choice only.
- Public users can call an aggregate-only RPC; they cannot read individual signup rows.
- Operator access uses Supabase Auth and server-side role checks.
- Pass redemption is an atomic database update; a code cannot be redeemed twice.
- Do not request customer contact or delivery address until the restaurant has agreed and the customer chooses to place an actual order. Keep that later workflow separate and minimal.

## Scope

This is a first-campaign MVP, not a payment or delivery-management platform. Price, opening hours, delivery area, and restaurant participation must be confirmed directly before orders are accepted.

## v2 improvements

- Share button uses the native share sheet where supported, with a copy-link fallback.
- Public interest counter refreshes every 30 seconds and when the tab becomes visible.
- Visitors can switch between pickup / delivery on the same anonymous device token without creating a second signup.
- After the restaurant agreement is confirmed, an admin can publish the agreed price, pickup window, delivery conditions, and a customer-facing note. The public page only reveals this information after the campaign reaches the confirmed stage.
- Existing Supabase projects must run `supabase/upgrade-v2.sql` once in SQL Editor. New projects can use the updated complete `supabase/schema.sql`.


## v3: 7:30 order-time poll

The public page now asks visitors to choose between:
- 7:30 is the order cutoff.
- The food must have reached the customer by 7:30.

Votes are anonymous and can be changed from the same browser token. Aggregate counts are public; individual votes are not. The poll is a preference survey, not a delivery-time promise.

Existing Supabase projects must run `supabase/upgrade-v3.sql` after v2. Fresh projects can run the complete `supabase/schema.sql`.
