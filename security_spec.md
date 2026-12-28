# Security Specification — Aston Inn Mataram User Access Control (`userAccess`)

## Data Invariants
1. Every document in `/userAccess/{userEmail}` is keyed by a normalized lowercase email (`^[a-z0-9._%+-]+@[a-z0-9.-]+\.[a-z]{2,}$`, 5–200 chars) matching `data.email`.
2. Unauthenticated or unverified-email callers (`email_verified != true`) cannot read or write any document.
3. Regular signed-in users can ONLY read their own `/userAccess/{authEmail}` document and update only their own `avatarUrl`, `displayName`, `lastLoginAt`, and `updatedAt` without altering `permissions`, `department`, `whatsappNumber`, `isDepartmentAdmin`, `isActive`, or `isOwner`.
4. Only active `'users'` admins (or primary owner `mataramit@astonhotelsinternational.com`) can list `/userAccess`, create/edit other users, set `department` (<= 80 chars), `whatsappNumber` (<= 24 chars), `isDepartmentAdmin` (boolean), or toggle menu permissions (`['signage', 'dashboard-tv', 'fo', 'fo-fuel', 'fo-car-log', 'fo-car-checklist', 'fo-offer-handle', 'fo-card', 'fo-settings', 'workorder', 'meal', 'meal-canteen', 'meal-hr', 'mod', 'mod-settings', 'sales-call', 'sales-admin', 'it-speedtest', 'it-wifi', 'users']`).
5. Primary owner `mataramit@astonhotelsinternational.com` cannot be deleted, deactivated, or stripped of `'users'`.

## Dirty Dozen Attack Payloads (All Must Return `PERMISSION_DENIED`)
1. Unauthenticated `get` on `/userAccess/mataramit@astonhotelsinternational.com`.
2. Signed-in user with `email_verified: false` attempting `get` on their own doc.
3. Non-admin signed-in user attempting `list` on `/userAccess`.
4. Non-admin signed-in user attempting `get` on another staff email doc (PII leak test).
5. Non-admin user attempting self-privilege escalation (`update` adding `'users'` to `permissions` or setting `isDepartmentAdmin: true`).
6. Non-admin user attempting `update` setting `isOwner: true` on themselves.
7. Admin attempting shadow-field injection (`{ ..., extraGhostField: true }`) on create/update.
8. Admin attempting to insert an invalid permission string (`permissions: ['superadmin']`).
9. Caller injecting an oversized `displayName` (> 100 chars), `whatsappNumber` (> 24 chars), or `userEmail` (> 200 chars).
10. Caller attempting to forge `createdAt` or `updatedAt` with a client timestamp instead of `request.time`.
11. Admin attempting to deactivate or delete owner `mataramit@astonhotelsinternational.com`.
12. Admin attempting to change `createdByUid` or `createdAt` during an `update`.
