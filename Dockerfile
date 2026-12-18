FROM node:24-bookworm-slim AS build
WORKDIR /app
COPY package*.json ./
RUN --mount=type=secret,id=proxy_ca if [ -s /run/secrets/proxy_ca ]; then export NODE_EXTRA_CA_CERTS=/run/secrets/proxy_ca; fi; npm ci --no-audit
COPY index.html ./
COPY src src
COPY shared shared
COPY public public
RUN npm run build && npm prune --offline --omit=dev --no-audit

FROM node:24-bookworm-slim
RUN apt-get update && apt-get install -y --no-install-recommends ca-certificates ffmpeg util-linux && rm -rf /var/lib/apt/lists/*
WORKDIR /app
COPY --from=build /app/node_modules node_modules
COPY --from=build /app/dist dist
COPY --from=build /app/shared shared
COPY server server
COPY package.json ./
RUN chmod -R a+rX /app
ENV NODE_ENV=production DATA_DIR=/var/lib/endwise PORT=3000
EXPOSE 3000
# A newly mounted volume may belong to root. Only the initial directory setup needs privileges.
CMD ["sh","-ec","install -d -m 700 -o node -g node \"$DATA_DIR\"; exec setpriv --reuid=node --regid=node --init-groups node server/index.js"]
