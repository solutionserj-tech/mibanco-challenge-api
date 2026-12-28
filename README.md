# mibanco-challenge-api

Microservicio del reto técnico Mibanco. Es el repositorio **consumidor**: contiene la aplicación, sus
pruebas, el Dockerfile, los manifiestos de Kubernetes y tres workflows que **solo invocan** a los
reusable workflows de [`devops-azure-framework`](https://github.com/solutionserj-tech/devops-azure-framework).

| Endpoint | Respuesta |
| --- | --- |
| `GET /node/health` | `200` + `{"status":"ok","service":…,"version":…,"commit":…,"uptimeSeconds":…,"timestamp":…}` |
| `GET /node/` | `200` + `text/plain` con `Hola Mibanco Challenge` |
| cualquier otra | `404` + `{"error":"not_found","path":…}` |

> **Por qué `/node` y no `/`.** La aplicación monta sus rutas bajo el prefijo que le llega en
> `BASE_PATH`, y el despliegue le pasa `/node`. Sin esa variable sirve en la raíz, que es lo que hace
> en local y en cualquier entorno que no se publique hacia fuera.
>
> El prefijo existe porque las dos aplicaciones del reto se publican por un túnel cuyo plan gratuito
> da **un solo dominio estático**: se reparten por ruta, no por host. Y **nadie reescribe esa ruta**
> por el camino —ni el `Ingress` que renderiza el framework ni el operador que lo traduce—, así que
> lo que el cliente pide es lo que llega aquí. Si la aplicación sirviera en `/health` mientras el
> público pide `/node/health`, la sonda de Kubernetes acertaría, el rollout terminaría en verde y el
> 404 solo aparecería pidiendo la URL pública a mano. Por eso el framework rechaza el perfil si las
> rutas no cuelgan del prefijo (D-059).

Stack: Node 22 · TypeScript 5.7 (ESM, `strict`) · Express · Vitest · Docker multistage sin root.

---

## 1. Arquitectura del pipeline

```
Pull Request ──► .github/workflows/ci.yml
                   ├─ ci       reusable-ci.yml          lint, typecheck, build, unit, integración, cobertura ≥80%
                   ├─ sast     reusable-sast.yml        CodeQL  → SARIF
                   ├─ sca      reusable-sca.yml         Trivy fs → JSON + SARIF
                   ├─ secrets  reusable-secrets.yml     Gitleaks sobre el rango base..head del PR
                   └─ gates    reusable-security-gates.yml   ◄── único check que decide el merge

main ─────────► .github/workflows/cd.yml ──► reusable-release.yml
                   ├─ prepare   tag inmutable = commit SHA
                   ├─ ci        pruebas sobre el commit de main
                   ├─ build     imagen (1 sola vez) + Trivy image + gate de imagen
                   ├─ publish   OIDC → ACR → devuelve el digest
                   └─ deploy    ⏸ APROBACIÓN (GitHub Environment)
                                 → kubectl apply + set image POR DIGEST
                                 → rollout status → smoke test /health y /
                                 → rollback automático + reverificación si falla

manual ───────► .github/workflows/rollback.yml ──► reusable-aks-rollback.yml
```

Todos los jobs arrancan en `contents: read`. `id-token: write` se concede **solo** a los jobs que
federan con Azure (`publish`, `deploy`, `rollback`).

### De qué versión del framework depende

Los siete workflows reusables que este repositorio invoca lo hacen con `@v1`. **`v1` no es una versión, es un puntero**: un tag
móvil que el framework reapunta al último `v1.x.y` estable. GitHub Actions lo resuelve en el momento
en que arranca el workflow, así que este repositorio recibe las correcciones del framework sin tocar
su `ci.yml` — y también recibe cualquier cambio que el framework publique, sin pedir permiso.

Ese es el trato: a cambio de no mantener nada, se delega en el framework cuándo cambia el pipeline.
Para control estricto de cadena de suministro se sustituye `@v1` por un tag exacto (`@v1.5.0`) o por
un SHA de commit. Es también la salida de emergencia: si una versión nueva rompe algo, se fija el
`v1.x.y` anterior mientras se arregla.

> Si ves un SHA en lugar de `@v1` en `ci.yml`, es un error: significa que una rama de validación se
> mergeó sin querer, y este repositorio dejó de recibir nada del framework. Ya pasó una vez
> ([PR #3](https://github.com/solutionserj-tech/mibanco-challenge-api/pull/3), revertido en el
> [PR #5](https://github.com/solutionserj-tech/mibanco-challenge-api/pull/5)).

## 2. Prerrequisitos

1. Un AKS y un ACR existentes y accesibles (el reto no exige aprovisionarlos).
2. Una identidad federada en Microsoft Entra ID con **dos** credenciales: una para `ref:refs/heads/main`
   y otra para `environment:<nombre>`. Roles mínimos: `AcrPush` sobre el ACR,
   `Azure Kubernetes Service Cluster User Role` sobre el clúster y `…RBAC Writer` acotado al namespace.
3. Un GitHub Environment con *required reviewers*.
4. El repositorio del framework accesible desde la organización.

**Vía automatizada:** [`terraform/`](https://github.com/solutionserj-tech/devops-azure-framework/tree/main/terraform) crea el ACR, el AKS y la identidad
federada, e imprime los comandos de `gh` que dejan este repositorio configurado.

**Vía manual, con los comandos `az` y `gh` listos para copiar:**
[`devops-azure-framework/docs/azure-setup.md`](https://github.com/solutionserj-tech/devops-azure-framework/blob/main/docs/azure-setup.md).

### Variables del repositorio (`Settings → Secrets and variables → Actions → Variables`)

| Variable | Ejemplo de contenido | Usada por |
| --- | --- | --- |
| `ACR_NAME` | nombre corto del ACR, **sin** `.azurecr.io` | `cd.yml` |
| `AKS_CLUSTER` | nombre del clúster | `cd.yml`, `rollback.yml` |
| `AKS_RESOURCE_GROUP` | resource group del clúster | `cd.yml`, `rollback.yml` |
| `AKS_NAMESPACE` | namespace destino | `cd.yml`, `rollback.yml` |
| `DEPLOY_ENVIRONMENT` | nombre del Environment protegido | `cd.yml`, `rollback.yml` |
| `PUBLIC_HOST` | host público por el que se publica; vacío no publica nada | `cd.yml` |
| `INGRESS_CLASS` | `ingressClassName` del controlador que atiende ese host | `cd.yml` |

> **`DEPLOY_ENVIRONMENT` no es un nombre libre.** El mismo valor tiene que aparecer **idéntico en
> tres sitios**: esta variable, el nombre del Environment en `Settings → Environments`, y el que se
> usó al crear la credencial federada, que va dentro de su `subject`
> (`repo:ORG/REPO:environment:<nombre>`). Si los tres no coinciden, el despliegue falla al pedir el
> token con `AADSTS700213: No matching federated identity record found`, un error que dice que no
> encuentra credencial pero **no dice qué nombre esperaba**. Para contrastar sin adivinar,
> `terraform output -raw federated_subjects` en el framework imprime los dos subjects exactos.

### Secretos del repositorio

| Secreto | Contenido |
| --- | --- |
| `AZURE_CLIENT_ID` | Application (client) ID de la identidad federada |
| `AZURE_TENANT_ID` | Tenant de Entra ID |
| `AZURE_SUBSCRIPTION_ID` | Suscripción del ACR y del AKS |

**No hay ningún client secret.** La autenticación es OIDC; estos tres valores son identificadores, no
credenciales, y aun así se guardan como secretos para no exponer la topología del tenant en los logs.

### Protección de `main`

Checks requeridos, con el nombre exacto que GitHub publica (un job que invoca un workflow
reusable se reporta como `<job llamante> / <job llamado>`, no como el id del job):

```
CI / CI
SAST / SAST (CodeQL)
SCA / SCA (Trivy)
Secret scanning / Secret scanning (Gitleaks)
Security gates / Security gates
```

Un contexto mal escrito no da error al aplicarlo y deja el PR esperando un check que nunca
llega. Configuración completa, con el payload listo para `gh api`, en
[`devops-azure-framework/docs/branching.md`](https://github.com/solutionserj-tech/devops-azure-framework/blob/main/docs/branching.md#3-protección-de-main).

## 3. Desarrollo local

```bash
npm ci
npm run lint              # ESLint (flat config)
npm run typecheck         # tsc --noEmit
npm run build             # dist/
npm run test:unit         # 13 pruebas unitarias
npm run test:integration  # 4 pruebas sobre el servidor HTTP real en puerto efímero
npm run test:coverage     # suite completa + coverage/coverage-summary.json
npm run dev               # tsx watch
```

### Contenedor

```bash
docker build \
  --build-arg APP_VERSION=1.0.1 \
  --build-arg COMMIT_SHA="$(git rev-parse HEAD)" \
  -t mibanco-api:local .

docker run --rm -p 3080:3000 mibanco-api:local
curl -s http://127.0.0.1:3080/health; echo
curl -s http://127.0.0.1:3080/; echo
```

Sin `BASE_PATH` la imagen sirve en la raíz. Para verla como en el despliegue, con su prefijo:

```bash
docker run --rm -e BASE_PATH=/node -p 3080:3000 mibanco-api:local
curl -s http://127.0.0.1:3080/node/; echo
curl -s -o /dev/null -w '%{http_code}\n' http://127.0.0.1:3080/health   # 404: el prefijo es real
```

Estas dos comprobaciones las hace ya el pipeline sobre la imagen recién construida
(`checks.smoke.enabled` en [`framework.yml`](.github/framework.yml)), incluido que el contenedor
no corra como root. Por eso este repositorio ya no lleva un script de smoke propio.

### Reproducir el gate de seguridad en local

```bash
./scripts/demo-security-gate.sh add      # inyecta una cadena de prueba generada al azar
docker run --rm -v "$PWD:/repo" zricethezav/gitleaks:v8.21.2 \
  detect --source /repo --no-git --redact --exit-code 0 --no-banner \
  --report-format json --report-path /repo/.artifacts/reports/secrets-report/gitleaks-report.json
./scripts/demo-security-gate.sh remove
```

## 4. Operación

| Acción | Cómo |
| --- | --- |
| Desplegar | Merge a `main`. El run se detiene esperando aprobación antes de tocar el clúster. |
| Re-desplegar sin reconstruir | `gh workflow run cd.yml -f skip-ci=true` |
| Rollback | `gh workflow run rollback.yml -f reason="…" [-f target-revision=N] [-f target-image-ref=…@sha256:…]` |
| Ver qué está desplegado | `kubectl get deployment/mibanco-api -n <ns> -o jsonpath='{.spec.template.spec.containers[0].image}'` |
| Ver quién desplegó y desde qué run | `kubectl describe deployment/mibanco-api -n <ns>` → anotaciones `mibanco.challenge/*` |

### Validar el despliegue con Postman

El pipeline ya corre su propio smoke tras el rollout; esta colección es para comprobarlo a mano,
desde fuera, sin depender de los logs del run.

El `Service` del clúster es **`ClusterIP` a propósito**: la API no está expuesta a internet. Para
alcanzarla hay que abrir un túnel primero, y dejarlo abierto mientras se ejecuta la colección:

```bash
kubectl -n <ns> port-forward svc/mibanco-api 18080:80
```

Después, [`postman/mibanco-challenge-api.postman_collection.json`](postman/mibanco-challenge-api.postman_collection.json)
se importa en Postman tal cual —`baseUrl` ya apunta a `http://127.0.0.1:18080`— o se ejecuta sin
interfaz:

```bash
npx newman@6 run postman/mibanco-challenge-api.postman_collection.json
```

Comprueba los dos requisitos obligatorios del reto —`GET /health` devuelve 200 y `GET /` devuelve
exactamente `Hola Mibanco Challenge`, en `text/plain`— más la forma del payload de salud. Son 11
aserciones.

La tercera petición es opcional y sirve para responder «¿lo que está corriendo es lo que creo?».
Se activa dando un SHA; sin él se omite en vez de dar un falso verde:

```bash
npx newman@6 run postman/mibanco-challenge-api.postman_collection.json \
  --env-var commitEsperado=$(git rev-parse main)
```

## 5. Trazabilidad

Cadena completa, verificable en los dos sentidos:

```
commit SHA ─► run de Actions ─► tag de imagen (= SHA) ─► digest ─► aprobación ─► revisión del Deployment
```

- El *job summary* de `cd.yml` publica una tabla con los seis eslabones.
- El `Deployment` lleva las anotaciones `mibanco.challenge/commit`, `/image-digest`, `/run-url`,
  `/deployed-at`, `/deployed-by` y `kubernetes.io/change-cause`.
- Desde el clúster se puede volver al commit exacto sin consultar a nadie.

## 6. Matriz de requisitos y evidencias

| # | Requisito del reto | Implementación | Evidencia |
| --- | --- | --- | --- |
| 1 | Microservicio con `GET /health` 200 | [`src/routes/health.ts`](src/routes/health.ts) | Pruebas + smoke test del run de `cd.yml` |
| 2 | `GET /` con "Hola Mibanco Challenge" | [`src/routes/root.ts`](src/routes/root.ts) | Prueba de integración + smoke test |
| 3 | Prueba unitaria | [`test/unit/`](test/unit) — 12 pruebas | Job `ci` del PR |
| 4 | Prueba de integración / smoke | [`test/integration/`](test/integration) | Job `ci`; *Smoke test de la imagen* en `build`; *Smoke test* del deploy |
| 5 | Dockerfile reproducible, multistage, no root | [`Dockerfile`](Dockerfile) — 4 etapas, `USER node` (uid 1000) | Job `build`: el smoke de imagen falla si `Config.User` es root |
| 6 | CI en PR: lint, build, pruebas, SAST, SCA, secretos | [`ci.yml`](.github/workflows/ci.yml) | 5 checks del PR |
| 7 | Gates que bloquean secretos y hallazgos críticos/altos | `reusable-security-gates.yml` + `policies/security-policy.yml` | Artefacto `security-gate-report` |
| 8 | Demostración de bloqueo intencional | [`scripts/demo-security-gate.sh`](scripts/demo-security-gate.sh) | [PR #1](https://github.com/solutionserj-tech/mibanco-challenge-api/pull/1) y [`docs/demostracion-bloqueo.md`](docs/demostracion-bloqueo.md): [rojo](https://github.com/solutionserj-tech/mibanco-challenge-api/actions/runs/50688216168) → [sigue rojo tras borrar el fichero](https://github.com/solutionserj-tech/mibanco-challenge-api/actions/runs/50690795036) → [verde al reescribir el historial](https://github.com/solutionserj-tech/mibanco-challenge-api/actions/runs/50691166585) |
| 9 | `main` publica imagen inmutable escaneada | `reusable-docker-build.yml` + `reusable-acr-publish.yml` | `az acr repository show-tags`; artefacto `publish-metadata` |
| 10 | Autenticación sin credenciales de larga duración | OIDC con `azure/login` | Ausencia de `AZURE_CLIENT_SECRET` en el repositorio |
| 11 | Aprobación previa al despliegue | `environment:` dentro de `reusable-aks-deploy.yml` | Run detenido en *Waiting for review* |
| 12 | Deployment y Service con probes y recursos | Plantillas del framework (`actions/k8s-manifests`), parametrizadas desde [`framework.yml`](.github/framework.yml) | `kubectl describe`; manifiestos renderizados en el log del job |
| 13 | Smoke tests automáticos de `/health` y `/` | Composite action `smoke-test` | Tabla *Smoke test* del job summary |
| 14 | Trazabilidad commit → run → digest → aprobación → despliegue | Anotaciones + job summary | Sección 5 |
| 15 | Rollback documentado y verificable | [`rollback.yml`](.github/workflows/rollback.yml) + `reusable-aks-rollback.yml` | Run de rollback con revisión origen/destino y motivo |

## 7. Decisiones de la aplicación

- **Apagado ordenado**: `SIGTERM`/`SIGINT` cierran el servidor antes de salir. Sin esto, un rollout
  corta peticiones en vuelo y el smoke test puede dar falsos negativos. Verificado:
  `docker stop` registra `shutdown_requested` → `shutdown_complete`.
- **Sin librería de logging**: logger JSON propio de ~25 líneas. Menos dependencias, menos superficie
  de SCA.
- **`npm`, `npx` y `yarn` se eliminan de la imagen final**, además de `apk upgrade`. El runtime solo
  ejecuta `node dist/server.js`; esos binarios arrastran decenas de dependencias propias. El escaneo
  pasó de **6 CRITICAL y 106 HIGH a 0**. Fue una corrección real del hallazgo, no una excepción en el gate.
- **`readOnlyRootFilesystem: true`** con `/tmp` como `emptyDir`, `capabilities.drop: [ALL]`,
  `seccompProfile: RuntimeDefault` y sin token de ServiceAccount montado.
- **`maxUnavailable: 0`**: un rollout fallido no retira capacidad; los pods anteriores siguen
  sirviendo mientras los nuevos no superan las probes.
- **Sin YAML de Kubernetes en este repositorio**: los manifiestos los aporta el framework y aquí
  solo se pasan nombre, puerto, réplicas y variables de entorno. El endurecimiento deja de ser
  editable por el equipo de producto, que es el objetivo. Si esta aplicación llegara a necesitar
  algo que la plantilla no expone (un volumen, un sidecar, un `ConfigMap`), la vía es
  `manifests-source: repo` con un directorio propio, no forzar la plantilla.
- **Ingress y HPA**: no se despliegan. Las plantillas de ejemplo viven en `templates/kubernetes/`
  del framework. Aplicarlas en un clúster sin controlador de Ingress o sin `metrics-server`
  rompería el despliegue.

## 8. Limitaciones conocidas

| Qué | Estado |
| --- | --- |
| Validación en un AKS/ACR reales | **Pendiente de infraestructura.** Los workflows están completos y pasan `actionlint`, pero el despliegue, la aprobación y el rollback no se han ejecutado contra un clúster real. Todo lo demás —app, pruebas, imagen, escaneos y motor de gates— sí se verificó en local. |
| `upload-sarif` a Code Scanning | Requiere GitHub Advanced Security en repositorios privados. El gate **no depende** de ello: evalúa el SARIF del artefacto del run. Si no hay GHAS, poner `upload-sarif: false`. |
| Environments protegidos | Requieren repositorio público o plan GitHub Team/Enterprise. |
| API server privado del AKS | Los runners hosted no llegarían. Haría falta un self-hosted runner o `az aks command invoke`. |
| Rollback de datos | Revierte la carga de trabajo, no migraciones ni datos. Sin base de datos en la v1, no aplica. |
| Terraform (+5 pts) | No implementado. El reto permite clúster existente y el plan lo deja para el final. |
| Frontend React y PostgreSQL | Fuera del alcance obligatorio por decisión explícita del plan. |

## 9. Estructura

```
src/                  config, logger, rutas, bootstrap
test/unit/            pruebas unitarias puras
test/integration/     pruebas sobre el servidor HTTP real
scripts/              demo-security-gate.sh (demostración del gate; no interviene en el despliegue)
.security/            exceptions.yml (vacío)
.github/workflows/    ci.yml · cd.yml · rollback.yml — solo invocan al framework
.github/framework.yml perfil declarativo: la forma de la aplicación
```

### El perfil declarativo

La **forma** de la aplicación —cómo se construye, qué expone, qué recursos pide, qué
comprobaciones pasa— vive en [`.github/framework.yml`](.github/framework.yml), no en el `with:`
de `cd.yml` ni en el de `ci.yml`. El framework lo lee, lo valida entero y falla antes de construir nada si algo no
cuadra: un `replicas: 0`, una ruta de salud sin barra inicial o una errata en un nombre de clave.

Antes eran 36 inputs sueltos en `cd.yml`, donde `workflow_call` solo podía comprobar tipo y
obligatoriedad. Ahora son 8, y los ocho que quedan son coordenadas de despliegue —registro,
clúster, grupo de recursos, namespace, environment— que cambian por entorno y no por aplicación,
y que salen de variables del repositorio.

El perfil lo leen **las dos rutas**: el despliegue, a través de `cd.yml`, y el pull request, a
través de `ci.yml`. Antes el runtime, su versión, el comando de tipos, la ruta de cobertura y el
umbral estaban escritos **dos veces en este repositorio** —en el perfil y en el `with:` de
`ci.yml`—, con nada que los mantuviera en sintonía.

> **Dónde están ahora `npm ci`, `npm run lint`, `npm run build` y las pruebas.** En ningún
> fichero de este repositorio. Este perfil no los declara, así que salen de los **valores por
> defecto de `reusable-ci.yml`**, que para Node son exactamente esos. Es lo mismo que ya ocurría
> en la ruta de despliegue, y es deliberado: declararlos aquí sería copiar los defaults del
> framework al consumidor, que es justo la duplicación que este cambio elimina. Para verlos,
> `docs/workflows.md` del framework, sección `reusable-ci.yml`.

La referencia de las 48 claves está en el framework:
`.github/actions/resolve-profile/README.md`.

## 10. Solución de problemas

Errores frecuentes del pipeline (OIDC, ACR, AKS, aprobación, acceso al framework) con síntoma, causa
y solución: [`devops-azure-framework/docs/azure-setup.md`](https://github.com/solutionserj-tech/devops-azure-framework/blob/main/docs/azure-setup.md#8-errores-frecuentes).
