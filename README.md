# sandboxes-app

The member-facing Sandboxes SPA, served at `sandboxes.<domain>`.

Start a sandbox, get a shell in the browser, stop it, share it. The
organization-wide fleet view lives in the [Console](https://github.com/agynio/console-app);
this app is scoped to the caller's own sandboxes and the ones shared with them.

- [Product spec](https://github.com/agynio/architecture/blob/main/product/sandboxes/sandboxes-app.md)
- [Architecture](https://github.com/agynio/architecture/blob/main/architecture/sandboxes-app.md)

## Develop

```sh
pnpm install
pnpm generate     # protobuf-es clients from buf.build/agynio/api
pnpm dev
```

`pnpm dev` proxies `/api` to `VITE_PROXY_TARGET` (default `http://gateway:8080`).

| Script | Purpose |
|---|---|
| `pnpm lint` | ESLint |
| `pnpm typecheck` | `tsc --noEmit` |
| `pnpm test` | Vitest |
| `pnpm build` | Production bundle into `dist/` |

## Configuration

Runtime configuration is read from `window.__ENV__`, written by the container
entrypoint from environment variables — so one image serves every environment.

| Variable | Purpose |
|---|---|
| `API_BASE_URL` | Gateway base path. Defaults to `/api`, same-origin |
| `OIDC_AUTHORITY` | OIDC issuer |
| `OIDC_CLIENT_ID` | OIDC client |
| `OIDC_SCOPE` | Requested scopes |
| `OIDC_RESOURCE` | Resource indicator, when the issuer needs one for a JWT access token |
