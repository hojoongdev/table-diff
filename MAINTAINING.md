# Maintaining table-diff

How to develop and release this package from any machine. The whole pipeline is
automated: you edit code and push a tag — GitHub Actions publishes to npm over
OIDC. **No npm token or `npm login` is needed on your laptop for releases.**

---

## Where everything lives

| Thing | Location |
|---|---|
| Source repo | https://github.com/hojoongdev/table-diff |
| npm package | https://www.npmjs.com/package/table-diff |
| CI (test on every push/PR) | `.github/workflows/ci.yml` |
| Release (publish on tag) | `.github/workflows/publish.yml` |
| Publish auth | npm **Trusted Publisher** (OIDC) — configured server-side on npmjs.com, tied to this repo + `publish.yml`. Works from any machine. |

Because publishing runs inside GitHub Actions via OIDC, a laptop only ever needs
**git push access to GitHub** — never npm credentials.

---

## One-time setup on a new machine

1. **Install prerequisites**
   - [Node.js](https://nodejs.org) **18 or newer** (for local dev/tests).
   - **git**.
   - *(Optional)* [GitHub CLI](https://cli.github.com) `gh` — handy for auth and watching workflow runs.

2. **Authenticate git to GitHub** (needed so `git push` works). Easiest:
   ```bash
   gh auth login          # GitHub.com -> HTTPS -> login with a browser
   ```
   This also configures git's credential helper. *(Alternatively set up an SSH key or a Personal Access Token.)*

3. **Clone and install**
   ```bash
   git clone https://github.com/hojoongdev/table-diff.git
   cd table-diff
   npm install
   ```

That's it — you're ready to develop and release.

---

## Everyday development

```bash
npm test            # run the test suite once (vitest)
npm run test:watch  # re-run tests on change
npm run typecheck   # tsc --noEmit
npm run build       # emit dist/ (ESM + CJS + .d.ts) via tsup
```

Workflow:
1. Edit `src/index.ts` (and add/adjust tests in `test/`).
2. `npm test` + `npm run typecheck` until green.
3. Commit and push to `main`.
4. The **CI** workflow runs the tests on Node 18 / 20 / 22 automatically.

> `dist/` is build output and is git-ignored — never commit it. It is rebuilt in
> CI and right before publishing.

---

## Releasing a new version (fully automated)

From a clean `main` (all changes committed):

```bash
npm version patch     # bug fix    0.1.2 -> 0.1.3   (use `minor` / `major` as needed)
git push --follow-tags
```

`npm version`:
- bumps the version in `package.json`,
- creates a commit, and
- creates the matching `vX.Y.Z` git tag.

`git push --follow-tags` pushes the commit **and** the tag. The tag triggers the
**Publish** workflow, which:
1. verifies the tag matches `package.json` (guards against a forgotten bump),
2. runs the tests,
3. `npm publish` over **OIDC** — no token, provenance attached automatically.

**You never run `npm publish` on your laptop.** Watch the release:

```bash
gh run watch $(gh run list --workflow Publish --limit 1 --json databaseId --jq '.[0].databaseId')
# or open the Actions tab: https://github.com/hojoongdev/table-diff/actions
```

Confirm it went live:

```bash
npm view table-diff version      # should show the new version
```

### Version bump cheatsheet (semver)
- `npm version patch` — bug fixes, no API change (`0.1.2 -> 0.1.3`)
- `npm version minor` — new backwards-compatible feature (`0.1.3 -> 0.2.0`)
- `npm version major` — breaking change (`0.2.0 -> 1.0.0`)

---

## Project structure

```
table-diff/
├── src/            # library + CLI sources
├── test/           # vitest suites
├── dist/                     # build output (git-ignored, generated)
├── .github/workflows/
│   ├── ci.yml                # test on push/PR (Node 18/20/22)
│   └── publish.yml           # publish on vX.Y.Z tag via OIDC
├── package.json              # exports (ESM+CJS), scripts, keywords
├── tsconfig.json             # strict TS config
├── tsup.config.ts            # build config (ESM + CJS + d.ts)
├── README.md
├── LICENSE                   # MIT
└── MAINTAINING.md            # this file
```

---

## Troubleshooting

| Symptom | Fix |
|---|---|
| `git push` asks for credentials / fails | Run `gh auth login` (or set up an SSH key / PAT) on this machine. |
| Publish workflow failed | `gh run view <run-id> --log-failed` to see the error. Common causes below. |
| `Tag vX.Y.Z does not match package.json version` | Use `npm version` to bump (it creates a matching tag) — don't hand-create tags. |
| Publish fails with an auth/OTP error | The Trusted Publisher may be missing/misconfigured on npm: npmjs.com → `table-diff` → Settings → Trusted Publisher → org `hojoongdev`, repo `table-diff`, workflow `publish.yml`. |
| Need to publish without CI (rare fallback) | Tokens are disallowed on this package. Use interactive 2FA: `npm login` then `npm publish --otp=<6-digit code>`. Normally never needed. |
| Local `npm test` fails after clone | Ensure `npm install` ran and Node is >= 18. |

---

## Notes

- **Trusted Publishing / OIDC** is why there is no `NPM_TOKEN` anywhere. npm is
  phasing out token-based publishing; this repo is already on the recommended path.
- The package ships **zero runtime dependencies**; the `devDependencies`
  (tsup, vitest, typescript) are only for building and testing.
- Keep the API **named-exports only** (no `default` export) — it keeps ESM and
  CJS consumers identical.
