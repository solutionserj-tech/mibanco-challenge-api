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

export function loadConfig(env: NodeJS.ProcessEnv = process.env): AppConfig {
  return {
    serviceName: env.SERVICE_NAME ?? 'mibanco-challenge-api',
    version: env.APP_VERSION ?? UNKNOWN_VERSION,
    commitSha: env.COMMIT_SHA ?? 'unknown',
    port: readPort(env.PORT),
    greeting: 'Hola Mibanco Challenge',
    shutdownTimeoutMs: 10_000,
  };
}
