import express, { type Express, type NextFunction, type Request, type Response } from 'express';
import { loadConfig, type AppConfig } from './config.js';
import { healthRouter } from './routes/health.js';
import { rootRouter } from './routes/root.js';
import { logger } from './logger.js';

export function createApp(config: AppConfig = loadConfig()): Express {
  const app = express();

  // Cabecera que delata el stack: se elimina para no dar información gratuita.
  app.disable('x-powered-by');

  // Cabeceras de seguridad. Van antes de las rutas para que las cubran todas,
  // incluidas las respuestas de 404 y 500. Son exactamente las tres que el
  // baseline pasivo de OWASP ZAP echa en falta —el framework lo ejecuta en el
  // CD y su gate bloquea desde `low`—, y ninguna cuesta nada en una API que no
  // sirve HTML:
  //   nosniff       el navegador no adivina el tipo de contenido.
  //   same-origin   otro origen no puede incrustar la respuesta.
  //   no-store      ningún intermediario guarda una respuesta que, en /health,
  //                 cambia en cada petición.
  // No se usa helmet: serían tres cabeceras a cambio de una dependencia más en
  // la cadena de suministro, que es justo lo que el SCA del framework vigila.
  app.use((_req: Request, res: Response, next: NextFunction): void => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Cross-Origin-Resource-Policy', 'same-origin');
    res.setHeader('Cache-Control', 'no-store');
    next();
  });

  app.use(express.json({ limit: '16kb' }));

  // Las rutas se montan BAJO el prefijo publico, no se reescriben al entrar: lo
  // que el cliente pide es lo que llega aqui, porque ni el Ingress que renderiza
  // el framework ni el operador que lo traduce en un tunel tocan la ruta. Con
  // BASE_PATH vacio el punto de montaje es "/" y esto es exactamente lo de antes.
  const mountPath = config.basePath === '' ? '/' : config.basePath;
  app.use(mountPath, rootRouter(config));
  app.use(mountPath, healthRouter(config));

  app.use((req: Request, res: Response) => {
    res.status(404).json({ error: 'not_found', path: req.path });
  });

  app.use((err: Error, _req: Request, res: Response, _next: NextFunction): void => {
    logger.error('unhandled_error', { error: err.message });
    res.status(500).json({ error: 'internal_error' });
  });

  return app;
}
