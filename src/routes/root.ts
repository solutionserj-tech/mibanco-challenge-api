import { Router } from 'express';
import type { AppConfig } from '../config.js';

/**
 * El reto exige que GET / devuelva exactamente el texto "Hola Mibanco Challenge".
 * Se devuelve como text/plain para que el smoke test pueda compararlo literalmente.
 */
export function rootRouter(config: AppConfig): Router {
  const router = Router();
  router.get('/', (_req, res) => {
    res.status(200).type('text/plain; charset=utf-8').send(config.greeting);
  });
  return router;
}
