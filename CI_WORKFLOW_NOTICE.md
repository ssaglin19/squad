# CI workflow pending

`.github/workflows/lint.yml` is not in this repository because the GitHub token used for the
push lacked the `workflow` scope. GitHub rejected any commit containing that file.

Add this file in the GitHub UI (or with a workflow-scoped token):

Path: `.github/workflows/lint.yml`

```yaml
name: lint
on: [push, pull_request]
jobs:
  lint:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4
      - uses: actions/setup-node@v4
        with: { node-version: 22 }
      - run: npm run lint
```

The workflow only runs `npm run lint`, which is already passing locally.
