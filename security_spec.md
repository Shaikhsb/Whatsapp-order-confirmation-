# Security Specification — WhatsApp Order Confirmation

## Data Invariants
1. Every document under `/users/{userId}` (shop settings, orders, templates) is strictly private to the verified authenticated owner (`request.auth.uid == userId && request.auth.token.email_verified == true`).
2. `ownerId` is immutable after creation and must always equal `request.auth.uid` and the path `{userId}`.
3. Document IDs (`userId`, `orderId`, `templateKey`) must match `^[a-zA-Z0-9_\-]+$` and be at most 128 characters.
4. All strings have explicit `.size()` bounds; `items` array is strictly bounded (`<= 50`) and validates index 0 shape when non-empty.
5. `createdAt` and `updatedAt` are strictly validated against `request.time` on create; `createdAt` is immutable on update and `updatedAt` must equal `request.time`.
6. No client can inject shadow/unknown fields (`hasOnly`).

## Dirty Dozen Test Payloads (must return PERMISSION_DENIED)
1. Unauthenticated `get` / `list` on `/users/u1/orders`.
2. Authenticated user `u2` attempting `get` / `list` on `/users/u1/orders` (PII leak).
3. Unverified email user attempting `create` on `/users/u1/orders/o1`.
4. `u1` creating an order with `ownerId: "u2"` (identity spoofing).
5. `u1` creating an order with a shadow field `isAdmin: true`.
6. `u1` creating an order with `customerName` > 120 chars (resource exhaustion).
7. `u1` creating an order with invalid `orderId` containing spaces or `$` (ID poisoning).
8. `u1` creating an order with `items.size() > 50` (unbounded array).
9. `u1` creating an order with forged `createdAt` (non-server timestamp).
10. `u1` updating an order to change `ownerId` or `createdAt` (immortal field mutation).
11. `u1` updating an order with invalid `status: "hacked"` (enum violation).
12. `u1` creating a template with `templateKey: "arbitrary_key"` or string > 2000 chars.
