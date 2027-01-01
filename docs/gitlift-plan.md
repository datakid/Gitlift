# GitLift plan: reliable lifting and Rewind

Updated 26 December 2026

## Purpose

Make pushing to GitHub work every time, turn failures into clear next steps, make browsing history fast, and let people travel back through a repository as easily as opening a folder.

The starting point was a failed push of 194 files. GitLift sent GitHub `refName` where the API requires `branchName`, the unit test expected the same wrong field, and the error message hid GitHub’s explanation.

## Principles

- No backend, analytics, third-party scripts or new network hosts.
- Tokens stay in memory, or in session storage only when the user opts in. They never appear in logs, URLs or local storage.
- New caches live in memory and are cleared on disconnect. Private file names and commit titles are never written to disk by them.
- No force pushes and no history rewriting.
- Existing drafts keep loading.
- The visual identity stays: same colours, fonts, icons and folder feel.

## Milestone 1: Pushing works, and GitHub proves it

**Goal.** Every commit path succeeds against the real service.

- Send `branchName` in the commit request.
- Keep the executable bit by using the tree-based write path for such files.
- Show GitHub’s own message under the friendly one, with the token redacted and the length capped.
- Run type checking, unit tests, a build and a live test in GitHub Actions.

**Accepted when** a 194-change push and a 401-file push each land as exactly one commit, file contents match by checksum, deleted files are gone, and temporary branches are cleaned up.

## Milestone 2: A protected branch becomes a next step

**Goal.** Nobody loses work to a branch rule.

- Check the branch rules while preparing the review.
- Offer **Send for review** (new branch, one commit, pull request), with **Push anyway** for people who can bypass rules.
- If GitHub rejects a push, keep the draft and the review open and say that nothing was lost.
- A failed rule check never blocks a push.

**Accepted when** a direct push to a protected branch is rejected clearly, the branch does not move, and the review route never writes to it.

## Milestone 3: History and branches are fast

**Goal.** Browsing feels instant.

- Cache repository snapshots in memory and compare them directly.
- Show cached history at once, refresh it in the background and group it by day.
- Show each branch with its last change, lock state and open pull request, with filtering and quick actions.

| Action | Maximum GitHub requests |
| --- | --- |
| Open History after Files has loaded | 0 before the list appears, 1 to refresh |
| Open a commit | 2 |
| Open the next older commit | 1 |
| Reopen a commit | 0 |
| Review 194 files in 40 folders | 2 |
| Show 100 branches with details | 1 |

## Milestone 4: Rewind

**Goal.** The folder becomes what it was at any point in time.

- A slider moves through commits. Past files open read only and are marked when they differ from today or no longer exist.
- **Bring back** restores a file, a folder or everything. A folder or everything matches that moment exactly, including deletions.
- Restoring is staged as one step that can be undone. Nothing is sent until the user pushes.
- The counts are confirmed first, one action is limited to 200 changes, and protected files are skipped and reported.
- **Past versions** lists a file’s history and opens Rewind at the chosen version.
- Repositories too large to load in full explain that Rewind is unavailable.

**Accepted when** an old file can be restored and pushed with its original checksum, quick slider movement loads only the final snapshot, and nothing overflows on a 390 px screen.

## Milestone 5: Dropped connections

**Goal.** A lost connection never locks the screen, loses work or duplicates a commit.

- Time out stalled requests, retry reads and let the user stop any action.
- After a lost reply, look for the commit on the branch instead of sending it again.
- Keep the draft and review open, and let Send for review resume.
- Open the app offline with a service worker that stores only public app files.

**Accepted when** `check-connection.html` passes, and turning Wi-Fi off during a push to a disposable repository leaves either one commit or a draft that can be pushed again.

## Out of scope

Cherry-picking by drag and drop, branch deletion, ahead and behind counts, squashing, background pushes while offline, new hosts and a visual redesign.

## Current status

Milestone 5 still needs its real network test. Milestones 1 to 4 are on `main` at commit `2ed72cd`, with [unit and live checks passing](https://github.com/datakid/Gitlift/actions/runs/52009850965). The live test depends on the `protected-check` branch and its pull request rule, so keep both.

## Open improvements

1. **Strengthen the protected-push test.** The current unit test checks a list the code never touches.
2. **Test the push screen logic automatically**, including rejection and Send for review. These were checked by hand in a browser.
3. **Add repeatable browser tests** for Rewind and narrow screens.
4. **Verify GitLab and Codeberg** against their live services.
5. **Test on a real phone** and with a screen reader.
6. **Search all branches.** The filter covers only those already loaded.
7. **Stop maintaining the preview file list by hand** in `preview/start.js`, where a new module breaks `check.html` if it is missing.
8. **Decide on mode-only changes**, which Rewind does not currently restore.

## Ideas for later
