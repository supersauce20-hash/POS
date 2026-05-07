# Security Specification - StoreFlow POS

## Data Invariants
1. A session must have a unique 5-digit code.
2. A cashier must be authenticated and verified.
3. A customer can only join an 'open' session.
4. Only the cashier or the joined customer can update a session.
5. Cart updates are only allowed before the session is 'completed'.
6. Items and Categories are immutable except by their owner.
7. Tip amounts and receipt requests must be within reasonable bounds.

## The Dirty Dozen Payloads

1. **Identity Spoofing**: Attempt to create a session with someone else's `cashierId`.
2. **Code Hijacking**: Attempt to join a 'joined' or 'active' session without being the authorized customer.
3. **Cart Poisoning**: Attempt to update a session cart with negative quantities or excessively large prices.
4. **Status Shortcutting**: Attempt to move a session directly from 'open' to 'completed' without joining.
5. **Tip Inflation**: Attempt to set a `tipAmount` that is negative or excessive (e.g., $1M).
6. **Shadow Update**: Attempt to update a session adding a `isVerified: true` field to the document.
7. **Privilege Escalation**: Attempt to delete a category owned by another user.
8. **PII Leak**: Attempt to list all sessions (should only allow listing 'open' sessions or those where the user is a participant).
9. **Orphaned Writes**: Attempt to update a session's `updatedAt` without using `serverTimestamp()`.
10. **Resource Poisoning**: Attempt to set a `restaurantName` that is 1MB in size.
11. **Action Bypass**: Attempt to update `status` and `cart` in the same operation when the role only allows one.
12. **Terminal Lock Break**: Attempt to update a session after it is marked 'completed'.

## Security Tests (Conceptual)
All payloads above MUST return `PERMISSION_DENIED`.
