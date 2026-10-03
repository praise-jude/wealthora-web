# Production image using Next.js standalone output (next.config.ts: output "standalone").
# Build:  docker build -t wealthora-web --build-arg NEXT_PUBLIC_SITE_URL=https://wealthora.com .
# Run:    docker run -p 3000:3000 --env-file .env.production wealthora-web

FROM node:24-alpine AS deps
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci

FROM node:24-alpine AS build
WORKDIR /app
ENV NEXT_TELEMETRY_DISABLED=1
# NEXT_PUBLIC_* values are inlined at build time, so pass them as build args.
ARG NEXT_PUBLIC_SITE_URL
ARG NEXT_PUBLIC_SUPPORT_EMAIL
ARG NEXT_PUBLIC_WITHDRAWAL_APPROVAL_THRESHOLD
ARG NEXT_PUBLIC_MEDIA_HOST
COPY --from=deps /app/node_modules ./node_modules
COPY . .
RUN npm run build

FROM node:24-alpine AS run
WORKDIR /app
ENV NODE_ENV=production \
    NEXT_TELEMETRY_DISABLED=1 \
    PORT=3000 \
    HOSTNAME=0.0.0.0
# Appwrite settings (APPWRITE_ENDPOINT / PROJECT_ID / API_KEY) are supplied at run time via --env-file, never baked in.
RUN addgroup -S nodejs -g 1001 && adduser -S nextjs -u 1001 -G nodejs
COPY --from=build --chown=nextjs:nodejs /app/public ./public
COPY --from=build --chown=nextjs:nodejs /app/.next/standalone ./
COPY --from=build --chown=nextjs:nodejs /app/.next/static ./.next/static
# Admin CLI inside the container: docker exec -e ADMIN_PASSWORD=... <container> node scripts/create-admin.ts you@co.com "Name"
COPY --from=build --chown=nextjs:nodejs /app/scripts ./scripts
COPY --from=build --chown=nextjs:nodejs /app/src/server/appwrite.ts /app/src/server/password.ts /app/src/server/schema.ts ./src/server/
USER nextjs
EXPOSE 3000
HEALTHCHECK --interval=30s --timeout=5s --start-period=20s --retries=3 \
  CMD wget -qO- http://127.0.0.1:3000/api/health || exit 1
CMD ["node", "server.js"]
