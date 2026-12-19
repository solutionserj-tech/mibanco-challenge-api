import { Router } from 'express';
import type { AppConfig } from '../config.js';

export interface HealthPayload {
  readonly status: 'ok';
  readonly service: string;
  readonly version: string;
  readonly commit: string;
  readonly uptimeSeconds: number;
  readonly timestamp: string;
}

/**
 * Construye el cuerpo de /health. Se expone aparte del Router para poder
 * verificarlo con una prueba unitaria sin levantar HTTP.
 */
export function buildHealthPayload(
  config: AppConfig,
  uptimeSeconds: number,
  now: Date = new Date(),
): HealthPayload {
  return {
    status: 'ok',
    service: config.serviceName,
    version: config.version,
    commit: config.commitSha,
    uptimeSeconds: Math.floor(uptimeSeconds),
    timestamp: now.toISOString(),
  };
}

export function healthRouter(config: AppConfig): Router {
  const router = Router();
  router.get('/health', (_req, res) => {
    res.status(200).json(buildHealthPayload(config, process.uptime()));
  });
  return router;
}
