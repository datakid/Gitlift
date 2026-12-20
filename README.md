# <img src="public/lift.svg" width="36" alt=""> GitLift

Push files and folders to **GitHub**, **GitLab**, or **both** from your browser. No terminal or GitLift server required.

![GitLift workspace with file staging, destination selection and commit review](screenshot.png)

## Push a change

1. Drop files or a folder. Click a staged file to preview it or edit its destination. Choose **Use folder contents only** to remove the outer directory.
2. Select a provider and an initialized repository. Connect with a short-lived token and check the branch.
3. Write a commit message. Choose **Review & push**, check every replacement, then **Confirm push**.

**Both** creates two independent commits, GitHub first. If GitHub succeeds and GitLab fails, only GitLab stays staged. After a network error, check the remote history before retrying.

**Ctrl/⌘ K** opens commands. **Session** exports, restores or clears a draft. **History** links to recent commits.

## Access and limits

- **GitHub:** [fine-grained token](https://github.com/settings/personal-access-tokens/new) for selected repositories with **Contents: Read and write**. Workflow changes may require additional permissions.
- **GitLab.com:** [personal access token](https://gitlab.com/-/user_settings/personal_access_tokens) with `api` scope. This grants broad access; use a short expiry.
- Connection tokens stay in memory until disconnect or reload. Drafts and history persist in this browser. JSON backups include file contents and are **not encrypted**. Use **Session → Local storage → Reset workspace** on shared devices.
- GitLift skips common private paths and applies included `.gitignore` rules. It checks for common credential patterns before upload, not every possible secret. Inspect files yourself, especially archives.
- No GitLift file-count or byte cap. Browser memory, local storage, network timeouts, provider request limits and branch rules still apply. Encoding in chunks does not split a commit. Use Git LFS for oversized assets.

## Run or deploy

Use Node.js 22.12+ and npm. Run `npm ci`, then `npm run dev`. Run `npm run build` and serve `dist/` over HTTPS on a trusted origin.

To update the existing GitLift repository via GitHub’s web uploader, drag `src/`, `public/`, `index.html`, `README.md` and `screenshot.png` into the repository root. Keep the existing package and configuration files. Do not upload `node_modules/` or `dist/` as source.
