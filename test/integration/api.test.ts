import type { AddressInfo } from 'node:net';
import type { Server } from 'node:http';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createApp } from '../../src/app.js';
import { loadConfig } from '../../src/config.js';

/**
 * Prueba de integracion: levanta el servidor HTTP real en un puerto efimero y
 * lo consulta por red, igual que hara el smoke test contra AKS.
 */
describe('API HTTP', () => {
  let server: Server;
  let baseUrl: string;

  beforeAll(async () => {
    const config = loadConfig({ APP_VERSION: '1.0.0', COMMIT_SHA: 'integration' });
    server = createApp(config).listen(0);
    await new Promise<void>((resolve) => server.once('listening', resolve));
    const { port } = server.address() as AddressInfo;
    baseUrl = `http://127.0.0.1:${port}`;
  });

  afterAll(async () => {
    await new Promise<void>((resolve, reject) =>
      server.close((err) => (err ? reject(err) : resolve())),
    );
  });

  it('GET /health responde 200 con status ok', async () => {
    const response = await fetch(`${baseUrl}/health`);
    expect(response.status).toBe(200);
    const body = (await response.json()) as Record<string, unknown>;
    expect(body).toMatchObject({ status: 'ok', commit: 'integration' });
  });

  it('GET / responde 200 con el texto exigido por el reto', async () => {
    const response = await fetch(`${baseUrl}/`);
    expect(response.status).toBe(200);
    expect(await response.text()).toBe('Hola Mibanco Challenge');
  });

  it('no filtra la cabecera x-powered-by', async () => {
    const response = await fetch(`${baseUrl}/health`);
    expect(response.headers.get('x-powered-by')).toBeNull();
  });

  it('pone las tres cabeceras de seguridad que el gate de DAST exige', async () => {
    const response = await fetch(`${baseUrl}/health`);
    expect(response.headers.get('x-content-type-options')).toBe('nosniff');
    expect(response.headers.get('cross-origin-resource-policy')).toBe('same-origin');
    expect(response.headers.get('cache-control')).toBe('no-store');
  });

  it('pone esas cabeceras también en una respuesta de error', async () => {
    // ZAP recorre la aplicación y evalúa lo que encuentra, incluidos los 404 de
    // /robots.txt y /sitemap.xml. Si las cabeceras solo cubrieran las rutas
    // felices, el escaneo seguiría bloqueando el release.
    const response = await fetch(`${baseUrl}/no-existe`);
    expect(response.status).toBe(404);
    expect(response.headers.get('x-content-type-options')).toBe('nosniff');
    expect(response.headers.get('cross-origin-resource-policy')).toBe('same-origin');
    expect(response.headers.get('cache-control')).toBe('no-store');
  });

  it('devuelve 404 JSON en una ruta inexistente', async () => {
    const response = await fetch(`${baseUrl}/no-existe`);
    expect(response.status).toBe(404);
    expect(await response.json()).toMatchObject({ error: 'not_found' });
  });
});
