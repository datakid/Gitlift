<p align="center"><img src="public/lift.svg" width="76" height="76" alt="GitLift icon"></p>
<h1 align="center">GitLift</h1>
<p align="center">Stage files, review diffs, and commit to GitHub, GitLab.com, or Codeberg from your browser.</p>

![GitLift workspace with file staging and destination controls](screenshot.png)

## Push a change

1. Connect an account. Choose a host, **Both** (GitHub + GitLab), or **All 3**. Select a repository and branch for each destination.
2. Drop files or folders into **Changes**, or use **Repository** to edit, rename, or delete a file. Removing a staged file only unstages it.
3. Enter a commit message. Choose **Review & push**, check each destination’s diff, then confirm. Unchanged files are skipped.

**Multiple destinations are independent.** GitLift checks branch heads, then writes in order: GitHub → GitLab → Codeberg. If a write fails, earlier commits stay in place. The failed and unattempted destinations remain staged. Check remote history before retrying, especially after a timeout. This copies staged changes, not repository history.

The repository browser shows the first destination. Select one initialized repository for branches, proposals, commit history, restore, and revert. Press `Ctrl/⌘ K` for commands or `?` for help.

## Run locally

Use Node.js 22.12+ and npm. No local Git checkout is required to use the running app.

```sh
npm ci
npm run dev
```

Run `npm test` for local tests and `npm run build` for type checking and a production build. Use `npm run preview` to inspect it. Deploy only `dist/` over HTTPS. The raw source page is a file viewer, not the built workspace.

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
- Text editing is limited to 1 MiB and remote blob decoding to 8 MiB. Large or binary changes may need local review. Empty directories and file mode changes are not staged.
- Local tests do not verify live provider writes, OAuth callbacks, or deployment-specific browser access. Test with disposable repositories first.
