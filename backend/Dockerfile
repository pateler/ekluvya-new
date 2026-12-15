# Backend API. Production deps only, non-root user, health check on /api/health.
# Secrets come from the runtime environment; .env and *.pem are kept out by .dockerignore.
# CloudFront signing key: mount it as a file and set CLOUDFRONT_PRIVATE_KEY_PATH.
FROM node:26.15.0-slim

ENV NODE_ENV=production
WORKDIR /app
# The app writes uploads/ and enterprise-enquiries.json under /app at runtime.
RUN chown node:node /app

COPY package.json package-lock.json .npmrc ./
RUN npm ci --omit=dev --no-audit --no-fund

COPY --chown=node:node . .
USER node

EXPOSE 5000
HEALTHCHECK --interval=30s --timeout=5s --start-period=20s --retries=3 \
  CMD node -e "fetch('http://127.0.0.1:'+(process.env.PORT||5000)+'/api/health').then(r=>process.exit(r.ok?0:1),()=>process.exit(1))"

CMD ["node", "server.js"]
