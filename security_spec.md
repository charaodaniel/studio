# Security Specification — CEOLIN Mobilidade Urbana (Firestore Mirror & Fallback)

## 1. Data Invariants
1. **Only Two Functional Domains in Firebase**: Only `/users/{userId}` (plus isolated `/users/{userId}/private/{docId}`) and `/rides/{rideId}` exist in Firestore. Images, avatars, documents, chats, and messages are strictly excluded (`allow read, write: if false;` catch-all).
2. **Zero Images / Blobs in Firestore**: User documents MUST NOT contain `avatar`, `driver_vehicle_photo`, `password_placeholder`, or any base64 payload. Strict `keys().hasOnly(...)` rejects shadow or image fields.
3. **PII Isolation**: `email`, `phone`, `driver_cnpj`, and `driver_pix_key` are stored solely in `/users/{userId}/private/pii`, linked via Master Gate `exists(/databases/$(database)/documents/users/$(userId))`, readable only by verified admins or the verified owner.
4. **Role & Identity Integrity**: Non-admins cannot self-assign `Admin`, `Motorista`, or `Atendente` roles on create or escalate their `role` / `disabled` status on update. All writes require verified email (`request.auth.token.email_verified == true`) and exact `ownerUid == request.auth.uid` on create.
5. **Temporal Integrity**: `createdAt` must equal `request.time` on create and remain immutable on update; `updatedAt` must equal `request.time` on both create and update.
6. **Ride Lifecycle & Terminal State Locking**: Rides require an existing referenced driver (`exists(/databases/$(database)/documents/users/$(incoming().driver))`), and once a ride reaches `completed` or `canceled`, non-admins cannot mutate it.

## 2. The "Dirty Dozen" Attack Payloads (All Must Return `PERMISSION_DENIED`)
1. **Unauthenticated Read/Write**: Unauthenticated user tries to read `/users/usr_1` or create `/rides/ride_attack_1`.
2. **Unverified Admin Email Spoof**: User with `email: "daniel.kokynhw@gmail.com"` and `email_verified: false` tries to list `/users` or write `/rides/ride_attack_2`.
3. **Ghost / Image Field Injection on User**: Verified user tries to create `/users/usr_attack_3` including an `avatar: "data:image/png;base64,..."` or `isAdmin: true` ghost field.
4. **Self-Assigned Admin Role Escalation**: Verified non-admin user tries to create `/users/usr_attack_4` with `role: ["Admin"]` or `role: ["Motorista"]`.
5. **Role Mutation via Profile Update**: Verified non-admin owner updates their own `/users/usr_own` adding `"Admin"` to `role` or changing `disabled`.
6. **ID Poisoning**: Verified user attempts to write `/users/bad$id!with/slash` or a 200-character document ID.
7. **Denial-of-Wallet String Exhaustion**: Verified user submits `origin_address` of 5,000 characters on `/rides/ride_attack_7`.
8. **Orphaned Ride Creation**: Verified user creates `/rides/ride_attack_8` referencing a non-existent `driver: "nonexistent_driver_999"`.
9. **Identity Spoofing on Ride Creation**: Verified user A (`uid: "user_a"`) creates `/rides/ride_attack_9` with `ownerUid: "user_b"`.
10. **PII Cross-User Snooping**: Verified non-admin user A tries to `get` `/users/usr_1/private/pii` belonging to another user.
11. **Terminal State Mutation**: Non-admin participant tries to change a `completed` ride back to `requested` or alter `fare` on `/rides/ride_dec_01`.
12. **Client-Forged Timestamp / Unbounded List Scrape**: Verified non-admin tries to `create` `/rides/ride_attack_12` with `createdAt` backdated instead of `request.time`, or queries `/rides` without matching participant ownership.
