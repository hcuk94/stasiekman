FROM node:24.24.0-bookworm-slim
ENV NODE_ENV=production
WORKDIR /app
RUN chown node:node /app
COPY --chown=node:node package.json package-lock.json ./
USER node
RUN npm ci --omit=dev --ignore-scripts --no-audit --no-fund
COPY --chown=node:node index.js server.js config.js siteConfig.js ./
COPY --chown=node:node controllers ./controllers
COPY --chown=node:node lib ./lib
EXPOSE 3000
CMD ["node", "index.js"]
