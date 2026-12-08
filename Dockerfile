FROM node:26-alpine AS build
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci --no-audit --no-fund
COPY tsconfig.json ./
COPY shared ./shared
COPY src ./src
# Ship only runtime code: drop compiled test suites, test helpers, and source maps.
RUN npm run build \
  && rm -rf dist/test dist/tests \
  && find dist \( -name '__tests__' -o -name '*.map' \) -prune -exec rm -rf {} +

FROM node:26-alpine AS runtime
ENV NODE_ENV=production PORT=5000
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci --omit=dev --no-audit --no-fund && npm cache clean --force
COPY --from=build --chown=node:node /app/dist ./dist
USER node
EXPOSE 5000
CMD ["sh", "-c", "node dist/scripts/seed.js && exec node dist/server.js"]
