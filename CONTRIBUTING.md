# Contributing

Thanks for helping with Office Strike.

## Before you start

- Small fixes: open a pull request.
- Big features: open an issue first, so we agree before you build.
- Security problems: do not open an issue. See [SECURITY.md](SECURITY.md).

## Set up

```bash
npm ci
npm run build && npm run signal   # http://localhost:8787
```

The code layout and how to add weapons, maps and other content are in the [README](README.md).

## Pull requests

1. Fork the repo and make a branch from `master`.
2. Keep one change per pull request.
3. Add a test for new game rules or fixed bugs.
4. Run `npm test`, `npm run typecheck` and `npm run build`.
5. For screen or control changes, also run `npm run e2e` and try it in a real browser.
6. Fill in the pull request template.

A pull request is merged when the `checks` job passes, a maintainer approves it and all review
comments are resolved. Every merge to `master` goes live on the public site.

## Assets

Use only assets you have the right to share (CC0 preferred). Credit each one in
`public/assets/LICENSES.md`.

## License

By contributing, you agree that your code is released under the [MIT License](LICENSE).
