# SugarPop 3D Security Specification

## Data Invariants
1. **Strict Ownership**: Every document in `/users/{userId}` can only be read or mutated by the matching authenticated user (`request.auth.uid == userId`).
2. **PII Isolation**: No email addresses, phone numbers, or account secrets are stored inside `/users`, `/leaderboard`, or `/customLevels`. Public collections expose only player display names and gameplay metrics.
3. **Immutable Attribution**: `ownerId` and `createdAt` cannot be modified after creation. `createdAt` and `updatedAt` must equal `request.time`.
4. **Score & Grid Integrity**: Leaderboard scores must be integers in `[0, 5000000]`, stars in `[0, 3]`, maxCombo in `[0, 999]`. Custom levels must have `size` in `[6, 8]`, `moves` in `[5, 60]`, `numColors` in `[4, 6]`, `targetScore` in `[500, 100000]`, and `cells.size() == size * size`.
5. **Action-Based Updates**: Updates strictly allowlist changed fields using `incoming().diff(existing()).affectedKeys().hasOnly([...])` while re-validating the entire document via `isValid[Entity](incoming())`.
6. **Public Query Guard**: `list` on `/leaderboard` requires `resource.data.isPublic == true`. `list` on `/customLevels` requires `resource.data.isPublic == true || (isSignedIn() && resource.data.ownerId == request.auth.uid)`.

## Dirty Dozen Adversarial Payloads
1. **Identity Spoofing on Leaderboard**: Signed-in user A submits a score with `ownerId: "userB"` -> DENIED.
2. **Unverified Email Write**: Signed-in user with `email_verified: false` attempts to post a score or level -> DENIED.
3. **Shadow Field Injection**: Submitting `isAdmin: true` or `verified: true` on `/users/{uid}` or `/leaderboard/{id}` -> DENIED (`hasOnly`).
4. **Oversized Document ID**: Attempting `create` at `/customLevels/` with a 1.5KB junk ID or spaces -> DENIED (`isValidId`).
5. **Negative / Overflow Score**: Submitting `score: -100` or `score: 999999999` -> DENIED.
6. **Client Timestamp Forgery**: Submitting `createdAt: Timestamp(2020-01-01)` -> DENIED (`== request.time`).
7. **Immutable Field Overwrite**: Updating `/customLevels/{id}` to change `ownerId` or `createdAt` -> DENIED.
8. **Invalid Grid Array Size**: Submitting a custom level with `size: 8` and `cells` of length 200 -> DENIED (`cells.size() == size * size`).
9. **Other Player Profile Read**: User A reads `/users/userB` -> DENIED.
10. **Other Player Level Edit**: User A edits title/cells of User B's custom level -> DENIED.
11. **Play Count Manipulation**: User A sets `playsCount` on User B's level from `2` to `9999` -> DENIED (only `+1` allowed).
12. **Blanket User Listing**: Attempting to list `/users` collection -> DENIED (`allow list: if false`).
