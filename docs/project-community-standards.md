# Project Community and Repository Standards

This document records the repository conventions and the current GitHub community-health baseline.

## GitHub entry points

- Bug reports and feature requests: `.github/ISSUE_TEMPLATE/`.
- Pull request checklist: `.github/pull_request_template.md`.
- Contribution workflow and code conventions: `CONTRIBUTING.md`.
- Community expectations: `CODE_OF_CONDUCT.md`.
- Private vulnerability reports: `SECURITY.md` and GitHub Private Vulnerability Reporting.
- User support: `SUPPORT.md`.
- Maintainer and release decisions: `GOVERNANCE.md`.

Issue form labels are intentionally limited to labels already present in the repository (`bug`, `enhancement`).

## Source and tooling conventions

- `.editorconfig` defines UTF-8, LF, final newlines, whitespace trimming and language-appropriate indentation.
- `.gitattributes` normalizes text line endings and marks common binary assets.
- Go changes must be `gofmt` formatted. The module language version is Go 1.27.4 and the toolchain is pinned to Go 1.27.5.
- Frontend dependencies are managed only by pnpm 10.32.1 with the committed lockfile and frozen installs.
- Conventional Commit-style subjects are used in current project history (`feat:`, `fix:`, `refactor:`, `test:`, `docs:`, `chore:`). This is a project convention, not yet an enforced commit-message gate.
- Pull requests should include relevant tests, compatibility impact, security considerations and documentation updates.

## Release discipline

- Release tags use `vMAJOR.MINOR.PATCH`.
- Release workflows build Linux amd64/arm64, macOS amd64/arm64 and Windows amd64 archives and publish SHA256 checksums.
- Release notes must distinguish implementation, synthetic fixture coverage and live-cluster verification.
- Do not amend or move an already published version tag to replace release contents; publish a new patch version for corrections.

## Open items

- **License selection is blocking a clear open-source licensing grant.** The repository currently has no `LICENSE` file. The project owner must choose the license and confirm the copyright holder and year before adding it.
- Decide whether to enable GitHub Discussions and whether to maintain a public roadmap.
- Add CODEOWNERS only after maintainers and review ownership are explicitly agreed.
- Add commit-message enforcement only if maintainers want to require the current Conventional Commit-style convention.
