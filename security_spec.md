# Security Specification — Teach It Back Firestore Rules

## 1. Data Invariants
1. All learner data (`users/{userId}`, `users/{userId}/sessions/{sessionId}`, `users/{userId}/lessons/{lessonId}`) is strictly private to `request.auth.uid == userId`.
2. Every subcollection document (`sessions`, `lessons`) requires the parent `/users/{userId}` document to exist (Master Gate), except when listing/deleting safely under `request.auth.uid == userId`.
3. `userId` / `uid`, `id`, and `createdAt` are immutable after creation.
4. All timestamps (`createdAt`, `updatedAt`) are validated strictly against `request.time`.
5. No arbitrary shadow fields are permitted: `create` enforces `hasAll` + `hasOnly`, and `update` enforces `affectedKeys().hasOnly(...)` wrapped by `isValid[Entity](incoming())`.
6. Every document ID matches `^[a-zA-Z0-9_\-]+$` and `<= 128` chars.
7. Every string and array enforces strict bounded `.size()` limits to prevent resource exhaustion.
8. Completed `sessions` are immutable record snapshots (create / read / delete only; no tampering with historical scores).
9. Anonymous/guest auth and email/password auth are intentionally enabled per user request ("all kinds of cloud signin"), with strict UID path isolation so no user can ever access another user's records.

10. Hidden subscription records (`users/{userId}/subscription/current`) allow owner read and default `free`/`active`/`none` initialization only; clients can never list, update, delete, or inject non-free plans or billing IDs.

11. Friend discovery uses minimal non-PII `/directory/{userId}` cards (no email) with bounded queries (`limit <= 5`).
12. Friend requests and chat rooms are strictly participant/member-scoped; non-members cannot read rooms, list messages, or join uninvited.

## 2. The "Dirty Dozen" Attack Payloads (All Must Return PERMISSION_DENIED)
1. **Cross-user profile read**: User B attempts `GET /users/userA`.
2. **Cross-user session spoof**: User B attempts `CREATE /users/userA/sessions/s1` with `userId: "userA"`.
3. **Mismatched UID inside own path**: User A attempts `CREATE /users/userA/sessions/s1` with `userId: "userB"`.
4. **Shadow field injection on profile**: User A attempts `CREATE /users/userA` with extra field `isAdmin: true`.
5. **Shadow field injection on lesson update**: User A attempts `UPDATE /users/userA/lessons/l1` adding `verified: true`.
6. **Score out of range / type poisoning**: User A attempts `CREATE /users/userA/sessions/s1` with `score: 99` or `score: "10"`.
7. **Historical score tampering**: User A attempts `UPDATE /users/userA/sessions/s1` changing `score` from `4` to `10`.
8. **ID poisoning**: User A attempts `CREATE /users/userA/lessons/` with a 300-character ID containing spaces/slashes.
9. **Client-forged timestamp**: User A attempts `CREATE /users/userA` with `createdAt` set to a past date instead of `request.time`.
10. **Unbounded array flooding**: User A attempts `CREATE /users/userA/sessions/s1` with 100 items in `coveredPoints`.
11. **Oversized lesson text**: User A attempts `CREATE /users/userA/lessons/l1` with a 50,000-character `lessonText`.
12. **Blanket list scraping**: User B attempts `LIST /users/userA/sessions` without owning `userA`.
13. **Client subscription self-upgrade**: User A attempts `CREATE` with `plan: "pro"` or `UPDATE /users/userA/subscription/current` changing `plan` or `billingProvider`.
14. **Directory scraping**: Signed-in user attempts `LIST /directory` with `limit > 5` or reads another user's email (not present in `/directory`).
15. **Chat eavesdropping / injection**: Non-member User C attempts `GET /chatRooms/roomAB` or `CREATE /chatRooms/roomAB/messages/m1`.
