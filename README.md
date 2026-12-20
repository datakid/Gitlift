# GitLift

Browser workspace for GitHub, GitLab.com and Codeberg. Based on [datakid/Gitlift at c9f164f](https://github.com/datakid/Gitlift/tree/c9f164f0f3af4e04d1491df9c56a615a8525c391). All 71 original paths are retained, including legacy files outside the active entry graph. This is an independent source workspace, not a commit to that repository or a deployed release.

## Run and validate

Use Node 22.12+ and npm in the extracted project directory:

```sh
npm ci
npm run typecheck
npm test
npm run build
npm run preview
```

Use `npm run dev` for development. The original package-lock.json is included in the source ZIP. For Vercel, use the repository root, Vite, `npm run build` and `dist` output. Build runs TypeScript first. Serve only `dist/` over HTTPS, not the raw project. The source-only static preview runs `source.js` for file inspection and ZIP export. Vite replaces that entry with `src/main.tsx` in dev and production. Production uses separate local assets, lazy CodeMirror chunks and `script-src 'self'`. Dev permits Vite's React refresh preamble. There is no service worker, telemetry, hosted font or runtime CDN.

`src/main.tsx` → `App.tsx` → `ui/AppShell.tsx`. Core validation, draft restore, encoding, Git hashes, line comparisons and commit planning live in `src/core`. `src/providers` supplies transport and host adapters. `src/state` handles drafts, accounts and workflow. `src/ui` holds components. `diff` supplies bounded line diffs; CodeMirror view/state provide editing, commands add undo and key bindings, merge provides the conflict view. Vitest runs local tests, not real pushes. The old singlefile plugin and unused utilities are not needed.

## Use the workspace

1. Select GitHub, GitLab, Codeberg or Both (GitHub + GitLab). Connect and pick a repository and branch. Drop files or folders into Changes, or use the file and folder pickers. Staged paths can be edited. Removing a staged item does not delete a remote file.
2. Repository reads a snapshot, opening folders on demand. View, download or edit ordinary files, or stage a rename or deletion. Private paths and special entries are restricted. Use the refresh button after external changes. In Both mode the browser shows GitHub; review checks both destinations independently.
3. Choose Check status to see each destination’s file statuses without writing anything. Enter a commit message and choose Review & push. No change means the Git blob SHA matches, so the file is omitted. Expand a row for counts and line differences. A rename writes the destination and deletes the old path. If the branch moved, expand the remote diff to see what changed since the prior snapshot, resolve text conflicts or explicitly accept applying your version. Review again after editing. Confirm only when the target, files and message are correct.
4. For one initialized repository, use Branches & proposals to create a branch or inspect open proposals. View proposal loads the current description, revision and merge or pipeline status when supplied. During review choose Propose changes to create a branch, commit and request a merge. These are separate provider operations: if one fails, check the branch and request list before retrying. Review files and checks on the provider before merging, squashing or closing.
5. Commit history shows 30 entries per page. Select one for a first-parent comparison or compare two branch tips. Restore a file by staging its past content. Undo a non-merge commit from an empty draft. GitHub and Codeberg stage inverse changes for review. GitLab uses its revert endpoint after confirmation, a dry run and another head check. Undo adds history, never rewrites it. Later edits to the same paths, unsupported modes or file/directory changes may require manual resolution.
6. History in the top bar is local push history. Session manages backup, restore and local reset. Ctrl/⌘ K opens commands, Ctrl/⌘ O adds files, Ctrl/⌘ Shift O adds a folder, Ctrl/⌘ M focuses the message, Ctrl/⌘ Enter starts review, Ctrl/⌘ S exports a backup, and ? opens help. Stage editor changes before leaving the editor.

## Access and privacy

- GitHub: use a [fine-grained token](https://github.com/settings/personal-access-tokens/new) for selected repositories with Contents read/write and, for proposals, Pull requests read/write. Workflow files and SSO can require additional authorization.
- GitLab: [personal token](https://gitlab.com/-/user_settings/personal_access_tokens) with `api`. Use a short expiry. Optional public-client OAuth uses PKCE. Register the exact app URL without a query or fragment, disable confidential-client mode, and set `VITE_GITLAB_CLIENT_ID` before building. The app requests `api` because `read_api write_repository` does not cover REST writes for commits and merge requests. This is broad access. Do not enable it if inappropriate.
- Codeberg: [application token](https://codeberg.org/user/settings/applications) for user reads and repository writes, plus proposal permissions as needed. Use initialized repositories. This adapter targets Codeberg's Forgejo API, not arbitrary self-hosted servers.
- GitHub App sign-in is off by default. Only configure `VITE_GITHUB_APP_CLIENT_ID` after registering the callback and separately hosting `exchange/github.mjs` at the same origin's `/oauth/github`. It needs `CLIENT_ID`, a server-only `CLIENT_SECRET` and the exact `REDIRECT_URI`. Do not place secrets in Vite variables. The optional exchange receives the code and verifier and returns only the token; it does not proxy repository data or write logs. Disable request/body logging at the host. No exchange service is provisioned here.
- OAuth state and verifier are held in sessionStorage (`gitlift-oauth`) and consumed on callback. Access tokens default to memory until reload/disconnect. Explicit tab retention uses `gitlift-tab` in sessionStorage. Browser session restoration may restore this storage. Disconnect on shared devices. An expired token requires reconnection. Only selected providers receive authenticated repository requests. File contents are sent after confirmation. Paths, branch and other metadata are used during review.
- IndexedDB through idb-keyval keeps the original `gitlift-v1` record `{d, logs}`. Optional staged item fields `from`, `remove` and `base` record rename, deletion and source revision. Older drafts load without a key change. `lift-theme` stays in localStorage. An additional `gitlift-text-cache` holds up to 32 remote UTF-8 blobs of up to 64 KiB each by provider, repository and SHA. Reset workspace also clears this cache. Use the same origin and browser profile for saved drafts. Wait for Saved locally before closing. Storage may be evicted. JSON backups include unencrypted file contents and settings but not account tokens, overrides, cached files or history. Keep them private.
- Path rules, nested .gitignore filtering, duplicate/conflict checks and credential scanning remain active. A false positive may be overridden for only that file object and path during the session. Do not override real secrets. Check archives and other unrecognized formats manually.

## Limits and release checks

GitHub existing branches use one GraphQL commit with `expectedHeadOid`. GitLab batches actions with `last_commit_id` for existing files (six parallel lookups); Codeberg batches operations with file SHAs. Both recheck the branch but neither provides the same server-enforced branch-wide compare-and-swap contract. A race is possible. Both mode checks both heads first, then writes GitHub before GitLab. If the second operation fails, only GitLab remains targeted. No automatic rollback or retry. Inspect remote history after a network interruption.

GitHub bootstrap uses a single Contents PUT for one file. Initialize separately before a multi-file first push. GitLab uses one create batch. Neither bootstrap is server-guarded against another first write. No force pushes. Remote blob decoding is limited to 8 MiB, text previews and editing to 1 MiB, comparison to 120 changed directory walks and 1,500 changed files. Oversized, binary, non-UTF-8 and very complex diffs require local inspection. Branch comparison uses the two tips, not a merge base. Empty directories and file modes are not modeled as staged changes. Some API listings omit mergeability; verify status on the provider.

This source has not been compiled or run in the editing environment. The source paths were checked against the public repository tree. Offline installation and a service worker are not included. No authenticated writes, OAuth callbacks, deployment, ZIP extraction or upstream push were performed. Before release:

- Run the commands above. Verify the built CSP, workers, responsive layout, keyboard navigation, CodeMirror and original draft restore on a test origin.
- Use disposable repositories to check GitHub single-file and GitLab multi-file first commits; initialize a branch between review and confirmation and ensure the app stops. Verify CORS and permissions for each provider, including Codeberg.
- Check a mixed add/edit/rename/delete push with a SHA-identical file and confirm only one commit per changed destination. Move the head during review, simulate a partial mirror failure and confirm changes remain recoverable.
- Exercise branch creation, requests, merge checks, close, paginated history, restore and revert. Test both configured OAuth flows, expiry, disconnect and tab retention. Never test these writes against production repositories.
