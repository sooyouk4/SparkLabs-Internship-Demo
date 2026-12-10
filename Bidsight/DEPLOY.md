# Deploying Bidsight

Nothing here has been run against a real host. The container contents were
verified locally (see **What was actually checked**); the hosting steps are
instructions, not a record of a deploy.

---

## The one constraint that decides everything

**Reviewer decisions live in memory, on `globalThis`.** `lib/store.ts` holds
the whole application state in the Node process. There is no database, by
design — the demo installs and runs with `npm install && npm run dev` and
makes no network calls at build or runtime.

Two consequences, and they are not negotiable without adding a datastore:

1. **Run exactly one instance.** Two replicas keep two different sets of
   decisions, and a load balancer will show a reviewer their work on one
   request and not the next.
2. **A restart loses the session.** Fixtures reseed, manual decisions do not
   come back. Any host that sleeps idle instances, or recycles them on a
   schedule, will look like the app silently reset.

This is why the app is packaged as a container rather than pushed to a
serverless platform. On Vercel, Netlify Functions, Lambda or Cloud Functions
each invocation can land in a fresh instance, so a decision made on one
request may be gone on the next. It will appear to work in a quick click-
through and fail in a demo.

**If the demo must go on a serverless host anyway**, say so in the UI or
accept the resets — do not debug it as a bug. The honest fix is a real store,
which is out of scope for this project.

---

## What the app needs from its host

| | |
|---|---|
| Runtime | Node **≥ 20.9** (`.nvmrc` pins 20.9.0; the image uses 22) |
| Process model | one long-lived process, one replica |
| Environment variables | **none** — the app reads no `process.env` anywhere |
| Database / cache / queue | none |
| Outbound network | none |
| Writable disk | none at runtime |
| Readable disk | `criteria/*.md` is read at runtime, so it must ship with the build |
| Port | `PORT`, default 3000 |
| Bind address | `HOSTNAME=0.0.0.0` in a container, or nothing is reachable |

No environment variables means there is nothing secret to configure, and
nothing to leak. Keep it that way: if a future change needs a key, it goes in
the host's secret store, never in a committed file or the image.

---

## Build and run

### Container (the intended path)

```bash
docker build -t bidsight .
```

```bash
docker run --rm -p 3000:3000 bidsight
```

The `Dockerfile` is three stages: install from the lockfile, build, then a
runtime image that carries the standalone server and no package manager.
Roughly 60 MB of application on top of the Node base image, against 482 MB of
`node_modules` on disk — the standalone bundle only traces what the server
actually imports.

It runs as a non-root user and has a healthcheck that asks the page for a 200.
That healthcheck proves the process is up; it does **not** prove the page is
correct.

### Without a container

```bash
npm ci && npm run build
```

```bash
PORT=3000 npm start
```

`next start` still works normally despite `output: "standalone"`.

To run the standalone bundle directly, Next leaves two directories for you to
copy — it does not put them in the bundle itself:

```bash
cp -r .next/static .next/standalone/.next/static && cp -r public .next/standalone/public
```

```bash
cd .next/standalone && PORT=3000 node server.js
```

---

## Hosts that fit

**Container hosts, one replica, no scale-to-zero** — Fly.io, Railway, Render,
Cloud Run (`--min-instances=1 --max-instances=1`), ECS, or any VPS with
Docker. Each takes the `Dockerfile` as-is; set the port and cap the instance
count at one.

**Any platform-managed Next.js host** (Vercel, Netlify, Amplify) will build
and serve this, and will hit the state problem above. Use one only if the
resets are acceptable.

On **Vercel specifically**, `next.config.ts` turns the container settings off
by itself. Vercel builds into its own output format and does the file tracing
itself; `output: "standalone"` makes Next write the server's `package.json`
into `.next/standalone/` instead, and the Vercel builder then fails with

```
ENOENT: no such file or directory, lstat '/vercel/build/.next/package.json'
```

The config checks `process.env.VERCEL`, which Vercel sets in every build, and
applies `output` and `outputFileTracingRoot` only when it is absent. The
`criteria/**` tracing stays on everywhere, because the app reads those files
at runtime on any host. Nothing needs to be set in the Vercel dashboard.

---

## Two things that will bite

**1. Rebuilding while the server is running serves a broken page.**
Next content-hashes its CSS chunks. Rebuild with `npm start` still running and
the HTML in memory points at a chunk that no longer exists on disk: the CSS
request 500s and every page renders unstyled. This is not a deployment bug and
there is nothing to fix in the app — restart the server after every build. It
matters here because it also silently invalidates any check you run against
the page.

**2. The standalone bundle's path depends on where Next thinks the root is.**
Next walks up looking for a workspace root. Left alone it chose a parent
directory of this project, and the bundle came out at
`.next/standalone/<parent>/<project>/server.js` — every documented path wrong,
and a `COPY .next/standalone ./` in a Dockerfile silently produces an image
that cannot start. `next.config.ts` pins `outputFileTracingRoot` to this
directory. Do not remove it.

---

## What was actually checked

Locally, on the production build:

| Check | Result |
|---|---|
| `npm run build` | compiles |
| `tsc --noEmit`, `eslint` | pass |
| Standalone bundle layout | flat: `server.js`, `node_modules`, `package.json`, `criteria` |
| `criteria/*.md` traced into the bundle | both files present |
| `node server.js` serves the app | `/`, `/portfolio`, `/settings` → 200 |
| CSS chunk and a webfont over that server | 200 |
| Runtime read of `criteria/` through the standalone server | works |

**Not checked:** the `docker build` itself — Docker is not installed on the
machine this was written on — and no deployment to any host was attempted.
