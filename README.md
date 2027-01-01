<p align="center"><img src="public/lift.svg" width="76" height="76" alt="GitLift icon"></p>
<h1 align="center">GitLift</h1>
<p align="center">Manage a GitHub, GitLab.com or Codeberg repository like a folder. Edit, upload and delete, step back when you need to, then send it all as one commit.</p>

![GitLift file manager with the history panel](screenshot.png)

## Push a change

1. Connect an account, then choose a repository and branch. **Files** opens like a file manager.
2. Open a file to edit it. Rename, move, delete, download, replace or create files. Uploads and dropped files go into the open folder.
3. Open **Changes**, compare each file, write a title and an optional description, then choose **Review & push**. Pick **Both** (GitHub + GitLab) or **All 3** there to send to several hosts. **Commit now** in the editor sends a single file.

**Multiple destinations are independent.**  GitLift checks branch heads, then writes in order: GitHub → GitLab → Codeberg. If a write fails, earlier commits stay in place. The failed and unattempted destinations remain staged. If a reply is lost, GitLift looks for the commit on the branch before sending anything again. This copies staged changes, not repository history.

**Files** shows the first destination. Select one initialized repository for branches, proposals, commit history, restore, and revert. Press `Ctrl/⌘ K` to find a file or an action, or `?` for help.

## Quick ways to work

- **Find anything** (`Ctrl/⌘ K`) searches actions and files in one box. Arrows and Enter also work when choosing a repository or branch. In very large repositories it covers opened folders only.
- **Paste to upload.** Copy a screenshot or file, then paste it into the open folder. Screenshots get a dated name.
- **Commit messages write themselves.** Leave the title empty and GitLift describes the change, such as `Rename a.ts to b.ts`. You can edit the title and description in the review before anything is sent. Pasting a whole message into an empty title fills both boxes, and **History** shows descriptions too.
- **Guided connection.** The token page opens with the name and permissions filled in on GitHub and GitLab. Codeberg shows the permissions to choose.
- **Faster repository switching.** The repository list is kept in memory, shown at once and refreshed in the background. It clears on disconnect.

## When the connection drops

- **Loading retries by itself.** Stalled requests time out. While the browser is offline, loading waits up to 10 minutes and resumes when the connection returns. The header shows `Offline` or `Reconnecting`.
- **Stop** appears beside every running action and gives control back at once. Stopping a push cannot recall a request that already reached the provider, so the next push checks for it first.
- **A commit is never blindly repeated.** When the reply is lost, GitLift looks for a commit with the same parent, title and file contents. If it is there, the push counts as delivered. If not, the draft and review stay open.
- **Send for review** continues on the branch or pull request an interrupted attempt created, as long as the review stays open. If only the pull request is missing, **Open the request** tries that step again.
- A failed refresh keeps the loaded files on screen, and closing the tab during a push asks first.
- **Opens offline.** In the production build, `public/sw.js` stores the app page, icons and manifest after the first visit. It never caches provider requests, tokens or repository data, and it does not push in the background. Repository files still need a connection. GitLift can also be installed as an app.

## File manager

- **Move and pick.** Drag files or folders onto a folder or breadcrumb to move them. Ctrl/⌘-click or Shift-click a row to pick it. Keys: arrows move, `X` picks, `Backspace` goes up, `/` searches, `Esc` clears.
- Resting the pointer on a file up to 256 KB loads it early so it opens faster. This uses one provider API request per new file.
- **Save change** or Ctrl/⌘ S in the editor adds the edit to your changes. Nothing reaches the host until you commit. Binary files and text over 1 MiB can be downloaded and replaced.
- **Before you commit** lists every action as a step. Click a step to go back or forward, or use Ctrl/⌘ Z and Ctrl/⌘ ⇧ Z. It keeps 80 steps. Steps clear after a push or reload; pending changes survive a reload.
- Deleted files stay in the list, struck through, with an undo button. Deleting or moving a folder applies to the files inside it. Protected files are kept.
- Search covers every folder. Very large repositories load one folder at a time, so search then covers opened folders only.
- **Upload → Replace project** at the top level swaps the project for a local folder. Files missing from that folder are marked as deleted. The uploaded `.gitignore` rules apply. Review the result before pushing.
- Drafts and push logs use the existing IndexedDB `gitlift-v1` record. `check.html` runs the file manager against a mock repository, and `check-connection.html` interrupts pushes and reviews against one. Both log to the console. Large trees can take time or hit provider limits; browser file access, memory, storage quotas and provider commit limits still apply.

## Rewind, review and speed

- **Rewind** beside Refresh turns the folder into a time machine. Slide to an earlier commit and the folder shows what it was then, with `Different now` or `Gone now` on files that changed. Files open read only. **Bring back** restores one file, one folder or everything as a single staged step (Undo works, nothing is sent until you push). A folder or everything also deletes files added since. Limits: repositories whose full tree is truncated cannot rewind, protected paths are skipped and counted, and one bring-back is capped at 200 changes. A draft that already touches an affected path stops the action. **Past versions** on an open file lists its commits and opens Rewind at the one you pick.
- **Send for review.** When GitHub reports that a branch only takes reviewed changes (rules or `viewerCanPush`), the review offers **Send for review**: it creates `lift/<message>-<MMDD-HHmm>`, makes one commit there and opens a pull request into the branch, never writing to it directly. **Push to <branch> anyway** stays available for people who can bypass rules. A protected rejection keeps the draft and the review open.
- **Push errors** show the friendly message first and `GitHub said: …` below it, with the token removed and the provider text cut to 200 characters.
- **Caches are memory only.** Full trees (last 12), history pages and branch details live in memory for the tab and are cleared on disconnect or Reset workspace. Nothing new is written to disk. History shows cached pages at once and refreshes in the background; opening a commit compares cached trees, and reviewing a push that touches more than 8 folders reuses them.
- **CI** (`.github/workflows/ci.yml`) runs `npm test` and `npm run build` (type check + build), then a live test (`npm run test:live`, `src/live/github.live.ts`) against temporary `gitlift-ci/<run>` branches: 134 files, a 194-change commit, 401 new files and a bring-back. It also pushes to `protected-check`, which must exist with a rule that requires pull requests. Pull requests run the unit tests and build only.

## Run locally

Use Node.js 22.12+ and npm. No local Git checkout is required to use the running app.

```sh
npm ci
npm run dev
```

Run `npm test` for local tests and `npm run build` for type checking and a production build. Use `npm run preview` to inspect it. Deploy only `dist/` over HTTPS. Without Vite, `index.html` falls back to `app.html`, a preview that uses local browser-only compilation in `preview/`, alternate dependency bundles and main-thread diff processing. **Download ZIP** in that preview exports the Vite sources with a direct `src/main.tsx` entry. Compiled preview modules are kept in the IndexedDB `gitlift-build` record, so repeat visits skip compilation. Vite bypasses the preview loader. Use the normal Vite build for production performance and real accounts. Verify the Vitest suite, production build, mobile controls and a disposable repository round trip before relying on bulk operations.

## Account access

Use short-lived tokens and limit repository access where possible.

| Host | Token permissions |
| --- | --- |
| [GitHub](https://github.com/settings/personal-access-tokens/new) | Contents: read/write. Add Pull requests: read/write for proposals. Workflows or SSO may require extra authorization. |
| [GitLab.com](https://gitlab.com/-/user_settings/personal_access_tokens) | `api` for REST writes. This grants broad access. |
| [Codeberg](https://codeberg.org/user/settings/applications) | `read:user` and `write:repository`. Add `write:issue` for proposals. Initialize the repository first. |

Token access works without a GitLift backend. Optional GitLab PKCE uses `VITE_GITLAB_CLIENT_ID` and a public client registered with the exact app URL. GitHub App sign-in requires `VITE_GITHUB_APP_CLIENT_ID` and a separately hosted same-origin `/oauth/github` exchange using `exchange/github.mjs` with `CLIENT_ID`, `CLIENT_SECRET`, and `REDIRECT_URI`. Never put secrets in Vite variables.

## Privacy and limits

- The browser calls provider APIs directly. Tokens stay in memory unless you opt into tab storage. Disconnect on shared devices. Drafts, local push history, and cached text can persist in browser storage. **Session → Export JSON** includes unencrypted staged content, not tokens. Keep backups private.
- Path checks, ignore rules, and credential scanning cannot catch every secret. Inspect files and archives before sending.
- GitHub checks the expected head on existing branches. GitLab and Codeberg use file-level checks; concurrent updates can still race. Initialize GitHub before a multi-file first push. No force pushes or automatic rollback.
- Text editing is limited to 1 MiB and remote blob decoding to 8 MiB. Large or binary changes may need local review. Empty directories and mode-only changes are not staged.
- Local tests do not verify live provider writes, OAuth callbacks, or deployment-specific browser access. Test with disposable repositories first.
