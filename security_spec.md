# Security Specification — Multilingual AI Coach

## 1. Data Invariants
1. Every document lives under `/users/{userId}` and belongs strictly to the authenticated, email-verified user whose `request.auth.uid == userId`.
2. English (`en`) and Romanian (`ro`) learning histories (and any future languages) are strictly isolated inside `/users/{userId}/languageProfiles/{languageCode}` and its subcollections; `languageCode` in data must always equal the path wildcard.
3. No audio recordings are stored in Firestore by default (`storeAudioRecordings` defaults to `false`).
4. Every create validates required keys (`hasAll`), allowed keys (`hasOnly`), server timestamps (`request.time`), string length limits, integer bounds, and enum values.
5. Every update passes `isValid[Entity](incoming())`, verifies immutable fields (`userId`, `languageCode`, `createdAt`), enforces `updatedAt == request.time`, and restricts modified keys via `affectedKeys().hasOnly(...)`.
6. Every subcollection rule performs a Master Gate check verifying the parent `/users/{userId}` or `/users/{userId}/languageProfiles/{languageCode}` exists.
7. Every `allow list` rule explicitly evaluates `resource.data.userId == request.auth.uid`.

## 2. The "Dirty Dozen" Attack Payloads (All Must Return PERMISSION_DENIED)
1. Cross-user read: User A tries to `get` `/users/userB/languageProfiles/en`.
2. Cross-user list: User A tries to `list` `/users/userB/languageProfiles/en/vocabulary`.
3. Identity spoofing on create: User A creates `/users/userA/languageProfiles/en/vocabulary/w1` with `userId: "userB"`.
4. Language cross-contamination: User A writes `languageCode: "ro"` inside `/users/userA/languageProfiles/en/vocabulary/w1`.
5. Shadow field injection: User A sends extra field `isAdmin: true` in `/users/userA`.
6. Invalid CEFR level: User A writes `currentLevel: "Z9"` in `/users/userA/languageProfiles/en`.
7. Client timestamp spoofing: User A writes `createdAt: new Date(2000, 0, 1)` instead of `request.time`.
8. Unverified email write: Authenticated user with `email_verified: false` tries to create `/users/userA`.
9. Path ID poisoning: User A tries to create a doc with ID containing `/` or spaces or >128 chars.
10. Resource exhaustion string: User A tries to write a 5000-character string into `term` (max 120).
11. Immutable field mutation: User A updates `userId` or `createdAt` on an existing vocabulary item.
12. Value poisoning on update: User A updates `mastery` to a boolean `true` or `reviewCount` to `-99`.
