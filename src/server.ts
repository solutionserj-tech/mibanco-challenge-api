import type { Server } from 'node:http';
import { createApp } from './app.js';
import { loadConfig } from './config.js';
import { logger } from './logger.js';

const config = loadConfig();
const app = createApp(config);

const server: Server = app.listen(config.port, () => {
  logger.info('server_started', {
    service: config.serviceName,
    version: config.version,
    commit: config.commitSha,
    port: config.port,
  });
});

/**
 * Apagado ordenado: Kubernetes envía SIGTERM antes de retirar el pod. Sin esto,
 * un rollout corta peticiones en vuelo y el smoke test puede dar falsos negativos.
 */
function shutdown(signal: string): void {
  logger.info('shutdown_requested', { signal });
  const forceExit = setTimeout(() => {
    logger.error('shutdown_timeout', { signal });
    process.exit(1);
  }, config.shutdownTimeoutMs);
  forceExit.unref();

  server.close((err) => {
    if (err) {
      logger.error('shutdown_failed', { error: err.message });
      process.exit(1);
    }
    logger.info('shutdown_complete', { signal });
    process.exit(0);
  });
}

process.on('SIGTERM', () => shutdown('SIGTERM'));
process.on('SIGINT', () => shutdown('SIGINT'));
