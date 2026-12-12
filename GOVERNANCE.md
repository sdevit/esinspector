# Project Governance

## Current project status

Inspect is maintained in the `sdevit/esinspector` repository. The initial repository maintainer is `@sdevit`, the repository owner. `.github/CODEOWNERS` records current review ownership. Additional maintainers may be appointed as the project grows.

## Contributions and decisions

- Changes are proposed through GitHub issues and pull requests.
- Maintainers review scope, correctness, security, maintainability, compatibility and test evidence before merging. Code-owner review is requested for all changes; required-review enforcement depends on repository rulesets / branch protection being enabled.
- Significant architectural or compatibility changes should be discussed in an issue before implementation.
- Maintainers may request revisions, defer work or close proposals that do not fit project goals or available maintenance capacity.

## Releases

- Releases are published from version tags after the release workflow and documented release gates pass.
- Release notes and known limitations must describe what was actually tested.
- A successful build or synthetic fixture does not establish live compatibility with Elasticsearch, OpenSearch or Easysearch.

## Maintainer roles

Maintainer membership and additional decision-making roles are assigned by the repository owner. This document will be updated if the project adopts a broader maintainer team or formal voting process.
