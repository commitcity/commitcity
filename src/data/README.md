# `src/data`

Adapters that turn external data (fixtures, the GitHub API) into `CityInput`. See [`docs/ARCHITECTURE.md` §10](../../docs/ARCHITECTURE.md#10-github-data).

| Module | What it does |
|---|---|
| `github/fetchCityInput.ts` | Fetches and normalizes one owner's public repositories. No Next.js; `fetch` and the clock are options, so tests replay `fixtures/github/` offline. |
| `github/getCityInput.ts` | The cached lookup pages call. Server only: reads `GITHUB_TOKEN`. |
| `github/oauth.ts` | GitHub OAuth code exchange. `fetch` is injectable. The access token is not returned. |
| `auth/session.ts` | HMAC-SHA256 session cookie. No clock and no GitHub token inside the payload. |
| `auth/flow.ts` | Start, finish, and end sign-in: redirects and cookie values, no Next.js. |
| `github/normalize.ts` | API repository → `RepoInput`, checked with `parseCityInput`. |
| `github/query.ts` | The GraphQL query and the response types. |
