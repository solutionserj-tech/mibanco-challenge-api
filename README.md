# mibanco-challenge-api

Microservicio del reto técnico Mibanco. Es el repositorio **consumidor**: contiene la aplicación y
workflows mínimos que invocan los reusable workflows de
[`devops-azure-framework`](../devops-azure-framework).

| Endpoint | Respuesta |
| --- | --- |
| `GET /health` | `200` + `{"status":"ok","service":…,"version":…,"commit":…,"uptimeSeconds":…,"timestamp":…}` |
| `GET /` | `200` + `text/plain` con `Hola Mibanco Challenge` |
| cualquier otra | `404` + `{"error":"not_found","path":…}` |

## Stack

Node 22 · TypeScript 5.7 (ESM, `strict`) · Express 4 · Vitest · Docker multistage sin root.

## Desarrollo local

```bash
npm ci
npm run lint          # ESLint (flat config)
npm run typecheck     # tsc --noEmit
npm run build         # dist/
npm run test:unit         # pruebas unitarias
npm run test:integration  # levanta HTTP real en puerto efímero
npm run test:coverage     # suite completa + coverage/coverage-summary.json
npm run dev           # tsx watch
```

### Contenedor

```bash
docker build --build-arg APP_VERSION=1.0.0 --build-arg COMMIT_SHA=$(git rev-parse HEAD) \
  -t mibanco-api:local .
docker run --rm -p 3080:3000 mibanco-api:local
npm run smoke -- http://127.0.0.1:3080
```

## Variables de entorno

| Variable | Default | Uso |
| --- | --- | --- |
| `PORT` | `3000` | Puerto de escucha. Falla al arrancar si no es un entero 1–65535. |
| `SERVICE_NAME` | `mibanco-challenge-api` | Nombre reportado en `/health`. |
| `APP_VERSION` | `1.0.0` | Versión reportada; la inyecta el build como `ARG`. |
| `COMMIT_SHA` | `unknown` | Commit desplegado; parte de la trazabilidad. |

## Estructura

```
src/            código de la aplicación (config, logger, rutas, bootstrap)
test/unit/      pruebas unitarias puras
test/integration/  pruebas sobre el servidor HTTP real
scripts/smoke.mjs  smoke test ejecutable contra cualquier base URL
k8s/            manifiestos de Kubernetes
.security/      excepciones de seguridad del repositorio
.github/workflows/  ci.yml · cd.yml · rollback.yml (solo invocan al framework)
```

## Decisiones de la aplicación

- **Apagado ordenado**: `SIGTERM`/`SIGINT` cierran el servidor antes de salir, para que un rollout de
  Kubernetes no corte peticiones en vuelo.
- **Sin librería de logging**: logger JSON propio de ~25 líneas; menos dependencias, menos superficie SCA.
- **`x-powered-by` deshabilitado** y cuerpo JSON limitado a 16 kB.
- **Imagen multistage de 4 etapas**: deps → build → prod-deps → runtime; el runtime solo lleva
  `dist/`, `node_modules` de producción y corre como el usuario `node` (uid 1000).
