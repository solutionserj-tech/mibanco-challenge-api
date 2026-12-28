/**
 * Configuración del servicio. Todo valor proviene del entorno para que la misma
 * imagen inmutable sirva en cualquier namespace sin reconstruirse.
 */
export interface AppConfig {
  readonly serviceName: string;
  readonly version: string;
  readonly commitSha: string;
  readonly port: number;
  readonly greeting: string;
  readonly shutdownTimeoutMs: number;
  /**
   * Prefijo bajo el que la aplicacion monta sus rutas. Vacio = la raiz, que es
   * el comportamiento de siempre y el de cualquier despliegue que no se publique
   * hacia fuera.
   */
  readonly basePath: string;
}

const DEFAULT_PORT = 3000;

/**
 * Version que se informa cuando APP_VERSION no llega. Es el mismo `0.0.0` que
 * el `ARG APP_VERSION` del Dockerfile: un numero que nadie publica. Sirve para
 * que una imagen mal construida se delate en `/health` en lugar de informar de
 * una version plausible, que es lo que hacia antes al devolver `1.0.0`.
 */
const UNKNOWN_VERSION = '0.0.0';

function readPort(value: string | undefined): number {
  if (value === undefined || value.trim() === '') {
    return DEFAULT_PORT;
  }
  const parsed = Number.parseInt(value, 10);
  if (Number.isNaN(parsed) || parsed <= 0 || parsed > 65535) {
    throw new Error(`PORT invalido: "${value}". Debe ser un entero entre 1 y 65535.`);
  }
  return parsed;
}

/**
 * Normaliza el prefijo publico.
 *
 * Por que existe: cuando el servicio se expone por un tunel con un solo dominio
 * estatico, cada aplicacion vive bajo su propio prefijo de ruta. Y NADIE
 * reescribe esa ruta por el camino -ni el Ingress que renderiza el framework ni
 * el operador que lo traduce-, asi que lo que el cliente pide es lo que llega
 * aqui: si el publico pide `/node/health`, esta aplicacion tiene que servir
 * `/node/health`, no `/health`.
 */
function readBasePath(value: string | undefined): string {
  if (value === undefined || value.trim() === '') {
    return '';
  }
  const text = value.trim();
  if (!text.startsWith('/')) {
    throw new Error(`BASE_PATH invalido: "${text}". Tiene que empezar por "/" o estar vacio.`);
  }
  // Una barra final sobra: Express la compondria con la del router y daria
  // "/node//". Y un BASE_PATH de "/" es la raiz dicha de otra forma.
  return text.replace(/\/+$/, '');
}

export function loadConfig(env: NodeJS.ProcessEnv = process.env): AppConfig {
  return {
    serviceName: env.SERVICE_NAME ?? 'mibanco-challenge-api',
    version: env.APP_VERSION ?? UNKNOWN_VERSION,
    commitSha: env.COMMIT_SHA ?? 'unknown',
    port: readPort(env.PORT),
    greeting: 'Hola Mibanco Challenge',
    shutdownTimeoutMs: 10_000,
    basePath: readBasePath(env.BASE_PATH),
  };
}
