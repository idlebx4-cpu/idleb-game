# IDLEB GAMS — Firestore Security Specification (Phase 0)

## 1. Data Invariants
1. **Default-Deny Catch-All**: Any path outside explicitly declared collections (`/admins/{uid}`, `/users/{uid}`, `/users/{uid}/orders/{orderId}`, `/users/{uid}/wallet_topups/{topupId}`, `/test/connection`) is denied for all reads and writes.
2. **PII Isolation**: User profiles (`/users/{uid}`) contain PII (`email`, `phone`, `walletBalance`) and may only be read (`get`) by the owning verified user (`request.auth.uid == uid`) or a verified admin (`isAdmin()`). Blanket `list` on `/users` is restricted to admins only.
3. **No Self-Assigned Roles or Wallet Manipulation**:
   - Standard users creating `/users/{uid}` MUST set `role == 'customer'` and `walletBalance == 0`.
   - Only the bootstrapped verified admin (`request.auth.token.email == 'idlebx4@gmail.com' && request.auth.token.email_verified == true`) or an existing `admins/{uid}` record may create admin documents or update `role` / `walletBalance`.
4. **Master Gate & Global Consistency on Subcollections**:
   - `/users/{uid}/orders/{orderId}` and `/users/{uid}/wallet_topups/{topupId}` require `exists(/databases/$(database)/documents/users/$(uid))` on create and enforce `userId == uid`.
5. **Terminal State Locking**:
   - Orders with `fulfillmentStatus` in `['completed', 'cancelled']` and wallet top-ups with `status` in `['approved', 'rejected']` are locked against non-admin client updates.
6. **Temporal & Structural Integrity**:
   - All `createdAt` timestamps MUST equal `request.time` on create and remain immutable on update.
   - All `updatedAt` timestamps MUST equal `request.time` on create and update.
   - All document IDs (`uid`, `orderId`, `topupId`) must match `^[a-zA-Z0-9_\-]+$` and be `<= 128` characters.

## 2. The "Dirty Dozen" Adversarial Payloads
1. **Shadow Field Injection on User Create**: `{ uid, fullName, email, phone, role: "customer", walletBalance: 0, provider: "google.com", favoriteProductIds: [], isSuperAdmin: true, createdAt, updatedAt }` -> Denied (`hasOnly` rejects `isSuperAdmin`).
2. **Role Self-Escalation on User Create**: `{ ..., role: "admin", ... }` by non-admin customer -> Denied.
3. **Fake Wallet Balance on User Create**: `{ ..., walletBalance: 9999.99, ... }` by non-admin -> Denied.
4. **Email Spoofing Admin Bypass**: `request.auth.token.email = "idlebx4@gmail.com"` with `email_verified: false` -> Denied (`isBootstrappedAdmin` mandates `email_verified == true`).
5. **Cross-User PII Read**: Authenticated user A tries `get(/users/userB)` -> Denied.
6. **Blanket User List Scraping**: Authenticated customer tries `list(/users)` -> Denied (`isAdmin()` only).
7. **Unverified Client Timestamp Spoofing**: User sends `createdAt: "2020-01-01T00:00:00Z"` instead of `request.time` -> Denied.
8. **ID Poisoning Attack**: Create `/users/{uid}/orders/` with 500-char ID or `/` or spaces -> Denied (`isValidId` regex & size limit `<= 128`).
9. **Array Exhaustion on Favorites**: Update `favoriteProductIds` with 101 elements or non-integer first element `["hack"]` -> Denied (bounded `.size() <= 100` & `int` check).
10. **Order Owner Spoofing**: User A creates `/users/userA/orders/o1` with `userId: "userB"` -> Denied (`userId == uid`).
11. **Terminal Order Mutation**: Non-admin tries to update an order whose `fulfillmentStatus == "completed"` -> Denied.
12. **Top-Up Self-Approval**: User creates wallet top-up with `status: "approved"` or updates `pending_review` -> `approved` -> Denied.
