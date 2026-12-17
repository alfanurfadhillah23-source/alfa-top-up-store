# Security Specification & Payload TDD

## 1. Data Invariants
1. **Admin Authority**: Only the verified store owner (`alfanurfadhillah23@gmail.com` with `email_verified == true`) can create, update, or delete `catalog_games`, `catalog_items`, `store_settings`, list all `orders`, or read `/orders/{orderId}/private/{docId}`.
2. **No-Login Public Checkout Integrity**: Unauthenticated storefront customers can read `catalog_games`, `catalog_items`, and `store_settings/payment`, and can create a new `orders/{orderId}` ONLY when `status == 'pending'`, `totalAmount == itemPrice + adminFee`, `createdAt == request.time`, and `updatedAt == request.time`.
3. **Immutable Order Core**: Once created, `invoiceCode`, `gameId`, `itemId`, `playerId`, `itemPrice`, `costPrice`, `adminFee`, `totalAmount`, and `createdAt` cannot be modified by non-admin callers.
4. **State Machine Integrity**: Public payment confirmation updates on `orders/{orderId}` may only advance `status` strictly forward (`pending -> paid -> processing -> success`) and only touch `['status', 'paymentReference', 'deliveryLog', 'updatedAt']`. Terminal states (`success`, `failed`) are locked against non-admin edits.
5. **PII Isolation**: Raw customer WhatsApp phone numbers are written exclusively to `/orders/{orderId}/private/contact` (atomically paired with the parent order via `existsAfter`) and are readable only by `isAdmin()`.
6. **No List Scraping**: Public `list` queries on `orders` and `store_settings` are strictly forbidden; public order lookup uses exact `get` by `invoiceCode`.

## 2. The "Dirty Dozen" Adversarial Payloads
1. **Unverified Admin Spoof**: `auth = { email: 'alfanurfadhillah23@gmail.com', email_verified: false }` attempting `update` on `catalog_items/mlbb-86` -> `PERMISSION_DENIED`.
2. **Customer Price Tampering**: Non-admin attempting `update` on `catalog_items/mlbb-86` to set `sellingPrice: 1` -> `PERMISSION_DENIED`.
3. **Payment Destination Hijack**: Non-admin attempting `update` on `store_settings/payment` to change `danaNumber` -> `PERMISSION_DENIED`.
4. **Instant Free Success Order**: Unauthenticated buyer creating `orders/ALFA-20261213-0001` with `status: 'success'` directly -> `PERMISSION_DENIED`.
5. **Zero-Price Arithmetic Bypass**: Buyer creating `orders/ALFA-20261213-0002` with `itemPrice: 22500, adminFee: 0, totalAmount: 100` -> `PERMISSION_DENIED`.
6. **Shadow Ghost Field Injection**: Buyer creating an order with extra `isAdminOverride: true` field -> `PERMISSION_DENIED`.
7. **ID Poisoning**: Buyer creating `orders/` with a 200-character or slash/dot-injected document ID -> `PERMISSION_DENIED`.
8. **Backdated Timestamp Spoof**: Buyer creating an order with client-supplied `createdAt` != `request.time` -> `PERMISSION_DENIED`.
9. **Order Price Mutation After Create**: Buyer updating `orders/ALFA-20261213-0001` to change `totalAmount` while advancing `status` -> `PERMISSION_DENIED`.
10. **Terminal State Revert**: Buyer attempting to update a `success` order back to `pending` -> `PERMISSION_DENIED`.
11. **Public Order List Scraping**: Unauthenticated caller running `list` on `/orders` -> `PERMISSION_DENIED`.
12. **PII Read Leak**: Unauthenticated or non-admin user attempting `get` on `/orders/ALFA-20261213-0001/private/contact` -> `PERMISSION_DENIED`.
