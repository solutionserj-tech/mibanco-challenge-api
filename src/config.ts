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
    version: env.APP_VERSION ?? '1.0.0',
    commitSha: env.COMMIT_SHA ?? 'unknown',
    port: readPort(env.PORT),
    greeting: 'Hola Mibanco Challenge',
    shutdownTimeoutMs: 10_000,
  };
}
