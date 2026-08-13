# Contributing

Use Node.js 20.19 or newer, install dependencies with `npm ci`, and keep changes focused.

Before requesting review, run:

```bash
npm run format:check
npm run lint
npm test
npm run build
npm run validate
npm audit --omit=dev --audit-level=high
npm run package:check
```

Add meaningful tests for provider contracts, normalization, filtering, and UI behavior. Test host-facing changes inside Power Platform ToolBox. Update `CHANGELOG.md` and `README.md` for user-visible behavior.

Never add credentials, tokens, tenant identifiers, environment URLs, customer records, raw workflow definitions, or other confidential information. All Power Platform calls must go through host-provided ToolBox bridges.

Participation is governed by [CODE_OF_CONDUCT.md](CODE_OF_CONDUCT.md).
