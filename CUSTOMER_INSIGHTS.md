# Breakfast Club — Customer Insights

This log stores product-relevant feedback without retaining the contributor's identity or private contact information.

## Initial feedback from Messenger

**Source:** The project owner’s summary of a Messenger conversation with a community member (CàDốt). The assistant has not independently inspected the Messenger thread.

**Captured for the project:** 2026-12-01

### Needs observed
- Audience includes office workers.
- Members want variety across the week rather than the same dish every day.
- One explicit dish request: mì bò kho.
- Other common nearby options mentioned: bún bò, bún riêu and cơm tấm.
- Members should be able to suggest dishes and vote for the next day's option.
- 7:30 AM was suggested as a possible daily cutoff / coordination time, but the process and feasibility have not been confirmed with a restaurant.

### Product implications
- Show a seven-day **proposed community menu**, not a restaurant's confirmed menu.
- Accept anonymous dish suggestions.
- Let each browser token vote for one dish for the next day; a voter can change their choice.
- Show a dish's state only when it is grounded: proposed, restaurant-confirmed available, sold out, or weekend-only.
- Keep a history of dishes that a restaurant has actually confirmed, to reduce repetition.
- Present 7:30 AM as a proposal for aggregating interest, not as an order deadline or delivery promise.

### Guardrails
- This feedback is not a website signup, verified vote, purchase, or commitment.
- Do not count the feedback as one of the 10 campaign signups.
- Do not say any dish is available on a given day until the restaurant confirms it.
- Breakfast Club only connects interested people and the restaurant. It does not accept orders, collect money, buy inventory, deliver food, or resolve the transaction.
- Do not store the member's Messenger name or contact details in the public website or database.
