# Contributing to smallBANG

## Running the project

```bash
npm install
npm run dev          # playground, at http://localhost:5173
npm test             # the full workspace test suite
```

## The test suite is the contract

As the README says: the test suite is the contract. Before opening a PR, make sure
`npm test` passes for every workspace you touched — a change that breaks a passing test
is a regression, not a matter of opinion.

## Pull requests

- Keep PRs focused on one change; unrelated cleanup belongs in its own PR.
- Describe *why* the change is needed, not just what changed — the code already shows that.
- Note any user-facing behavior change in the PR description.

## License

By contributing, you agree your contribution is licensed under this repo's MIT license.

## Code of Conduct

Everyone in this project follows our [Code of Conduct](CODE_OF_CONDUCT.md). Please read it.
