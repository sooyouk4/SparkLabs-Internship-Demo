# Bidsight runs as one long-lived Node process.
#
# Reviewer decisions live in memory on `globalThis` (lib/store.ts), so every
# instance keeps its own copy. Two instances answer with different data and a
# cold start loses the session's decisions. That is a deliberate property of a
# demo with no database — it means this image should run as a single replica,
# and it is the reason the app is packaged as a container rather than pushed
# to a serverless platform. DEPLOY.md spells out what that costs.

# ── Dependencies ───────────────────────────────────────────────────────────
# Its own stage so a change to application code does not reinstall anything.
FROM node:22-alpine AS deps
WORKDIR /app
COPY package.json package-lock.json* ./
# `npm ci` installs exactly the lockfile, and fails rather than resolving a
# new tree. A deploy that quietly picks up a different version of a dependency
# is not the build that was tested.
RUN npm ci

# ── Build ──────────────────────────────────────────────────────────────────
FROM node:22-alpine AS builder
WORKDIR /app
COPY --from=deps /app/node_modules ./node_modules
COPY . .
ENV NEXT_TELEMETRY_DISABLED=1
RUN npm run build

# ── Run ────────────────────────────────────────────────────────────────────
FROM node:22-alpine AS runner
WORKDIR /app

ENV NODE_ENV=production
ENV NEXT_TELEMETRY_DISABLED=1
ENV PORT=3000
# Bind to every interface. The default is localhost, which inside a container
# means nothing outside the container can reach it.
ENV HOSTNAME=0.0.0.0

# Run as a user that cannot write to its own application files.
RUN addgroup --system --gid 1001 nodejs \
 && adduser --system --uid 1001 nextjs

# `output: "standalone"` puts the server and only the modules it actually
# needs in .next/standalone. Static assets and `public/` are NOT included —
# Next leaves copying them to whoever builds the image.
COPY --from=builder --chown=nextjs:nodejs /app/.next/standalone ./
COPY --from=builder --chown=nextjs:nodejs /app/.next/static ./.next/static
COPY --from=builder --chown=nextjs:nodejs /app/public ./public

USER nextjs
EXPOSE 3000

# The app has no health endpoint, so this asks the page itself. A build with a
# missing CSS chunk or an unreadable `criteria/` still returns 200 here —
# this says the process is up, not that the page is correct.
HEALTHCHECK --interval=30s --timeout=3s --start-period=10s --retries=3 \
  CMD node -e "fetch('http://127.0.0.1:'+process.env.PORT+'/').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"

CMD ["node", "server.js"]
