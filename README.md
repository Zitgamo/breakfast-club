# Breakfast Club — Community Deal Platform

Breakfast Club is a two-sided deal-discovery platform. People with a shared need can propose a deal and become its deal steward; merchants can publish an offer to move stock or create demand. Other members can discover deals and register interest.

**The person who proposes a community deal is responsible for developing it.** They find the supplier, gather interested people and negotiate directly. Breakfast Club provides the publishing, discovery and interest-counting infrastructure.

## What the platform does

- **Community-originated deals:** any member can create an idea, set a target group size, share an indicative desired price and become the deal steward.
- **Merchant-originated offers:** a restaurant or supplier can publish its own offer, including the merchant name, offer terms, available quantity and expiry.
- **Discovery:** search by title, category, supplier or area; filter community ideas and merchant offers.
- **Interest signals:** members can indicate interest once per deal per browser token. This is not an order, reservation or payment commitment.
- **External discussion channel:** deal creators can add a group-chat or contact URL. It is revealed to a member only after they register interest.
- **Deal steward workspace:** the creator can update the deal stage from the same browser that created it.
- **Anonymous by default:** no customer name, phone number, email, home address, payment or account is required for interest or community deal creation.

## What Breakfast Club does not do

- Does not sell goods or food.
- Does not accept or aggregate binding orders.
- Does not collect money, deposits or payments.
- Does not buy, store or hold inventory.
- Does not arrange or perform delivery.
- Does not negotiate on behalf of the creator.
- Does not guarantee that a merchant offer, price or stock is real.
- Does not settle disputes between buyers and merchants.

A deal card and its interest count are discovery signals only. The deal creator and each interested participant communicate and transact directly with the supplier if they independently choose to do so.

## Deal types

### Community idea
The creator describes a need, category, area and target group size. The target price is indicative only. The creator is the deal steward and leads supplier outreach and negotiation.

### Merchant offer
A merchant-originated post contains the supplier name and the terms they choose to publish. The website labels the information as supplier-provided; members should confirm availability and terms directly with the supplier before transacting.

## Deal stages

- **Đang tìm người:** the creator is gathering interest.
- **Đang thương lượng:** the creator is discussing terms with a supplier.
- **Đã kết nối:** the creator reports that the supplier and interested group have been connected. It does not indicate that Breakfast Club completed a sale.
- **Tạm dừng:** the creator paused development.
- **Đã kết thúc:** the creator closed the listing.

## Supabase setup

1. Configure `config.js` with the Supabase Project URL and anon/publishable key. Never commit a service-role or secret key.
2. New projects should apply `supabase/schema.sql`, the documented legacy upgrades, and then migrations in timestamp order.
3. Existing production project migrations through 2026-12-01:
   - `supabase/migrations/20261201140542_ops_test_markers.sql`
   - `supabase/migrations/20261201180000_community_menu_feedback.sql`
   - `supabase/migrations/20261201183000_menu_rolling_fallback.sql`
   - `supabase/migrations/20261201184500_attribute_initial_dish_feedback.sql`
   - `supabase/migrations/20261201190000_menu_partial_week_preservation.sql`
   - `supabase/migrations/20261201191500_validate_menu_status_updates.sql`
   - `supabase/migrations/20261201203000_deal_marketplace.sql`
   - `supabase/migrations/20261201204500_owner_deal_workspace.sql`
   - `supabase/migrations/20261201210000_deal_discussion_channels.sql`
4. GitHub Pages deploys from repository root on pushes to `main`; Pages source must remain GitHub Actions.

## Anonymous ownership and privacy

- Deal creation generates a random owner token and stores it in local browser storage. That token is the capability to update the listing; it is not public.
- Clearing browser storage or switching devices loses the creator's management capability. The listing remains visible, but the creator may no longer manage it.
- A deal discussion URL is supplied by the creator and opens outside Breakfast Club. Verify the destination before sharing personal details or transacting.
- Participant interest is keyed by a random browser UUID, with one interest record per browser token per deal.
- Application tables have RLS enabled and direct public table grants revoked. Public interaction goes through narrowly scoped RPC functions.
- Public read RPCs return only listing fields and aggregate interest counts. They never return creator tokens or visitor tokens.
- Rate limits apply to public deal creation and joining.

## Operational metrics

Do not treat raw interest signals as verified unique humans or binding demand. Useful early indicators include:
- active deals with at least one interested person;
- time from deal creation to first interest;
- share of deals that reach their target group size;
- number of creators who return to develop another deal;
- direct creator-reported connection outcomes.

## Legacy pilot modules

The earlier Breakfast Pass, restaurant redemption, and weekly menu-vote modules remain in the database during this transition for backwards compatibility and data retention. They are no longer part of the current platform interface or positioning. Do not re-enable them as an order or fulfilment workflow without an explicit product decision.

## Local validation

The CI workflow runs:
- JavaScript syntax checks;
- HTML/config/RPC contract checks;
- responsive marketplace static checks.

The monitor workflow checks that the public homepage assets load and that the public deal-board RPC returns the expected shape.
