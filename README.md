# GitLift

Push files and folders to GitHub, GitLab.com, or both from a static browser app. No terminal, local Git checkout, GitLift server, analytics, telemetry, third-party scripts, hosted fonts, or CDN required.

## Push a change

1. Drop files or folders into **Staged files**, or use **Browse files** / **Add folder**. Click a file for a text-only preview and path editing. Matching staged paths replace earlier entries only after confirmation. **Use folder contents only** removes the outer directory.
2. Pick a provider, repository and branch. **Connect account** or the repository picker prompts for a personal access token.
3. Write a commit message. Click **Review & push**, check the destinations and every addition and replacement, then **Confirm push**.

**Both** writes two independent commits, GitHub first. If GitHub succeeds and GitLab fails, only GitLab stays staged. There is no automatic rollback. Check remote history after a network interruption before retrying.

**Ctrl/⌘ K** opens commands; **Ctrl/⌘ O** adds files, **Ctrl/⌘ Shift O** adds a folder, **Ctrl/⌘ M** focuses the message, **Ctrl/⌘ Enter** starts review and **Ctrl/⌘ S** exports a backup. **?** opens help. **Session** manages local drafts and **History** links to successful pushes from this browser, not the full remote history.

## Access and privacy

- **GitHub:** [fine-grained token](https://github.com/settings/personal-access-tokens/new), selected repositories, **Contents: Read and write**. Workflow changes may require additional permissions. Authorize organization SSO if required.
- **GitLab.com:** [personal access token](https://gitlab.com/-/user_settings/personal_access_tokens) with `api` scope. This grants broad access; use a short expiry. OAuth is not part of this release.
- Connection tokens live in memory only until disconnect or reload. Only the chosen providers receive API requests, directly from the browser. Review reads remote metadata. File contents are uploaded only after confirmation.
- Draft files, paths, message, destinations and local push history are stored in this origin’s IndexedDB under `gitlift-v1` using the original `{d, logs}` structure. `lift-theme` in localStorage holds the theme. Keep the same origin to access existing drafts. Changes are debounced; hiding the page triggers a best-effort save. Wait for **Saved locally** before closing the page. Browser storage can be evicted. **Session → Export JSON** contains file contents and settings, **unencrypted**, not your connection tokens or history. Protect backups. On shared devices, use **Session → Local storage → Reset workspace** before leaving.
- GitLift filters unsafe paths, common private files and nested `.gitignore` rules supplied with the drop. It checks for path conflicts and common credential patterns before upload. Check for other secrets yourself, especially in archives. Browser memory, storage, timeouts, provider size limits and branch rules apply. Use Git LFS for oversized files.

## Provider safeguards and limits

- Review walks only directories needed for staged paths at the reviewed commit. Symlinks, submodules and file/folder conflicts block unsafe replacements. An incomplete single-directory listing fails closed.
- Existing GitHub branches use one GraphQL commit with `expectedHeadOid`. GitLab batches actions into one commits request, verifies the branch immediately before writing and supplies `last_commit_id` for existing files (six lookups at a time). GitLab's REST endpoint does not provide an equivalent atomic branch-wide expected-head condition; an unrelated change can race the final check. No force pushes or history rewriting.
- Empty repositories: the app checks that no branches exist, previews a first commit and checks again before writing. GitHub uses one Contents PUT for a **single** file. For a multi-file first upload, initialize GitHub separately, then review the complete batch. GitHub [does not allow creating refs in empty repositories](https://docs.github.com/en/rest/git/refs#create-a-reference). GitLab uses one [batch of create actions](https://docs.gitlab.com/api/commits/). Neither bootstrap path has a server-enforced expected-head guard. These first-write paths have mocked tests, not authenticated live verification. Use an initialized branch for the strongest available checks.

## Development and deployment

Use Node 22.12+ and npm. Run `npm ci`, `npm run dev`, `npm run typecheck`, `npm test` (Vitest), and `npm run build` (typecheck then Vite). `npm run preview` serves the built site. Deploy all of `dist/` via HTTPS on a trusted origin. Script, style, font and favicon are inlined; the web manifest and platform icons ship alongside `index.html`. No service worker.

`index.html` → `src/main.tsx` → `src/App.tsx` (error boundary and shell). `src/core/` contains file, draft and commit logic; `src/providers/` contains adapters and the only HTTP transport; `src/state/` handles drafts, in-memory accounts and actions; `src/ui/` contains the panels, dialogs and browser file helpers. Vitest is the added test dependency for safety and transport regression tests.

## Verification and scope

`npm test` runs local core, provider and workspace tests. Tests use simulated provider responses and never upload files. Public GitHub and GitLab directory reads were checked separately. GitHub's [GraphQL documentation](https://docs.github.com/en/graphql/reference/commits) describes appending to an existing ref with a required expected head, not creating a branch. Anonymous GraphQL access was rejected. A cross-origin preflight and an invalid-code POST to the GitHub OAuth endpoint showed no browser CORS permission; no valid-code exchange was tested. No sign-in proxy is deployed.

Before relying on bootstrap in production, verify the first push using disposable, genuinely empty projects: review a single file on GitHub and a multi-file batch on GitLab, confirm once, and check each host has exactly one root commit with the intended paths. Repeat after initializing the branch between review and confirmation; the app must stop without a second commit. Do not use production repositories for these checks.

**Phase 0 only.** Still pending: authenticated empty-repository tests, repository browsing, content diffs, remote delete/rename UI, branch creation, proposals, remote history, revert, editing, conflict resolution and OAuth. The commit builders support deletions, but removing a staged file never deletes a remote file.
