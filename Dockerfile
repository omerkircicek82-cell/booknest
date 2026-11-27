FROM node:24-bookworm-slim@sha256:873f586f3794f52281bd039bf02c048a0be08fde619338f9941bad1eb6b34530

ENV NODE_ENV=production \
    HOST=0.0.0.0 \
    PORT=3000 \
    BASE_PATH=/site \
    DATA_DIR=/data

WORKDIR /app
COPY --chown=node:node package.json package-lock.json ./
RUN npm ci --omit=dev --ignore-scripts --no-audit --no-fund \
    && mkdir -p /data \
    && chown node:node /data

COPY --chown=node:node server.js ./
COPY --chown=node:node lib/ ./lib/
COPY --chown=node:node img/ ./img/
COPY --chown=node:node index.html kitap.html admin.html panel.html ./
COPY --chown=node:node script.js book.js admin.js style.css admin.css content.json ./
COPY --chown=node:node deploy/docker/healthcheck.cjs ./deploy/docker/healthcheck.cjs

USER node
EXPOSE 3000
HEALTHCHECK --interval=15s --timeout=5s --start-period=15s --retries=3 \
  CMD ["node", "deploy/docker/healthcheck.cjs"]
CMD ["node", "server.js"]
