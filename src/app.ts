import express, { type Express, type NextFunction, type Request, type Response } from 'express';
import { loadConfig, type AppConfig } from './config.js';
import { healthRouter } from './routes/health.js';
import { rootRouter } from './routes/root.js';
import { logger } from './logger.js';

export function createApp(config: AppConfig = loadConfig()): Express {
  const app = express();

  // Cabecera que delata el stack: se elimina para no dar información gratuita.
  app.disable('x-powered-by');
  app.use(express.json({ limit: '16kb' }));

  app.use(rootRouter(config));
  app.use(healthRouter(config));

  app.use((req: Request, res: Response) => {
    res.status(404).json({ error: 'not_found', path: req.path });
  });

  app.use((err: Error, _req: Request, res: Response, _next: NextFunction): void => {
    logger.error('unhandled_error', { error: err.message });
    res.status(500).json({ error: 'internal_error' });
  });

  return app;
}
