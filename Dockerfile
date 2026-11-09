# Production image: builds the web app, then runs the server as an unprivileged user.
FROM node:22-alpine AS build
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci
COPY . .
RUN npm test && npm run build

FROM node:22-alpine
WORKDIR /app
ENV NODE_ENV=production HOST=0.0.0.0 DATA_DIR=/data
COPY package.json package-lock.json ./
# tsx runs the TypeScript server directly, so it ships with the runtime dependencies.
RUN npm ci --omit=dev && npm install --no-save tsx@4 && npm cache clean --force
COPY --from=build /app/dist ./dist
COPY server ./server
COPY shared ./shared
RUN mkdir -p /data && chown node:node /data
USER node
VOLUME /data
EXPOSE 5180
HEALTHCHECK --interval=30s --timeout=3s CMD wget -qO- http://127.0.0.1:5180/healthz || exit 1
CMD ["npx", "tsx", "--disable-warning=ExperimentalWarning", "server/index.ts", "--prod"]
