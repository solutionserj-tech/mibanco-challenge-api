# syntax=docker/dockerfile:1.7

# ---------------------------------------------------------------------------
# Imagen base fijada por version concreta para que el build sea reproducible.
# El digest exacto se resuelve en CI y queda registrado en los metadatos del
# release; aqui se fija la version para no depender del tag movil "22-alpine".
# ---------------------------------------------------------------------------
ARG NODE_IMAGE=node:22.21-alpine3.21

# ---------- 1. Dependencias completas (incluye devDependencies) -------------
FROM ${NODE_IMAGE} AS deps
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci --no-audit --no-fund

# ---------- 2. Compilacion TypeScript -> dist/ ------------------------------
FROM deps AS build
WORKDIR /app
COPY tsconfig.json tsconfig.build.json ./
COPY src ./src
RUN npm run build

# ---------- 3. Dependencias solo de produccion ------------------------------
FROM ${NODE_IMAGE} AS prod-deps
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci --omit=dev --no-audit --no-fund && npm cache clean --force

# ---------- 4. Runtime minimo y sin root ------------------------------------
FROM ${NODE_IMAGE} AS runtime

ARG APP_VERSION=0.0.0
ARG COMMIT_SHA=unknown
ARG BUILD_DATE=unknown

LABEL org.opencontainers.image.title="mibanco-challenge-api" \
      org.opencontainers.image.description="Microservicio del reto tecnico Mibanco" \
      org.opencontainers.image.version="${APP_VERSION}" \
      org.opencontainers.image.revision="${COMMIT_SHA}" \
      org.opencontainers.image.created="${BUILD_DATE}" \
      org.opencontainers.image.source="https://github.com/solutionserj-tech/mibanco-challenge-api" \
      org.opencontainers.image.licenses="UNLICENSED"

ENV NODE_ENV=production \
    PORT=3000 \
    APP_VERSION=${APP_VERSION} \
    COMMIT_SHA=${COMMIT_SHA}

WORKDIR /app

# Dos reducciones de superficie, en una sola capa:
#  1. apk upgrade aplica los parches de seguridad de Alpine publicados despues
#     de que se cortara el tag de la imagen base.
#  2. El runtime solo ejecuta `node dist/server.js`: npm, npx y yarn no hacen
#     falta y arrastran decenas de dependencias propias (tar, cross-spawn,
#     pacote, minimatch...) que el escaner reporta como vulnerabilidades de la
#     imagen. Eliminarlos es la correccion real, no una excepcion en el gate.
RUN apk upgrade --no-cache \
    && rm -rf /usr/local/lib/node_modules/npm \
              /usr/local/bin/npm \
              /usr/local/bin/npx \
              /opt/yarn-* \
              /usr/local/bin/yarn \
              /usr/local/bin/yarnpkg

# La imagen node:alpine ya trae el usuario "node" (uid/gid 1000) sin privilegios.
COPY --chown=node:node package.json ./
COPY --from=prod-deps --chown=node:node /app/node_modules ./node_modules
COPY --from=build --chown=node:node /app/dist ./dist

USER node
EXPOSE 3000

# Healthcheck del contenedor. En Kubernetes mandan las probes del Deployment,
# pero esto hace la imagen util tambien con docker run / docker compose.
# La ruta se compone con BASE_PATH, no con /health fijo: la aplicacion monta sus
# rutas bajo ese prefijo, asi que con BASE_PATH=/node el healthcheck tiene que
# pedir /node/health. Dejarlo fijo marcaba el contenedor como unhealthy en el
# unico despliegue donde el prefijo se usa, que es justamente el publico.
HEALTHCHECK --interval=30s --timeout=3s --start-period=10s --retries=3 \
  CMD node -e "fetch('http://127.0.0.1:'+(process.env.PORT||3000)+(process.env.BASE_PATH||'').replace(/\/+$/,'')+'/health').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"

# Forma exec: node queda como PID 1 y recibe SIGTERM para el apagado ordenado.
CMD ["node", "dist/server.js"]
