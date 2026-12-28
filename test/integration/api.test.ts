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

/**
 * La aplicacion sirve BAJO su prefijo publico.
 *
 * Cuando el servicio se expone por un tunel con un solo dominio estatico, cada
 * aplicacion vive bajo su propio prefijo. Nadie reescribe la ruta por el camino:
 * ni el Ingress que renderiza el framework, ni el operador que lo traduce. Asi
 * que lo que el cliente pide es lo que llega aqui.
 */
describe('API HTTP bajo un prefijo', () => {
  let server: Server;
  let baseUrl: string;

  beforeAll(async () => {
    const config = loadConfig({ APP_VERSION: '1.0.1', COMMIT_SHA: 'integration', BASE_PATH: '/node' });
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

  it('las dos rutas responden bajo el prefijo', async () => {
    const salud = await fetch(`${baseUrl}/node/health`);
    expect(salud.status).toBe(200);
    expect((await salud.json()) as Record<string, unknown>).toMatchObject({ status: 'ok' });

    const raiz = await fetch(`${baseUrl}/node/`);
    expect(raiz.status).toBe(200);
    expect(await raiz.text()).toBe('Hola Mibanco Challenge');
  });

  it('el prefijo sin barra final tambien responde, sin redireccion', async () => {
    // La ruta del Ingress es `/node`. Express quita el punto de montaje y deja
    // la ruta vacia, que el router trata como `/`: responde directamente, sin el
    // 307 que haria otro framework.
    const response = await fetch(`${baseUrl}/node`, { redirect: 'manual' });
    expect(response.status).toBe(200);
    expect(await response.text()).toBe('Hola Mibanco Challenge');
  });

  it('con prefijo, la ruta sin prefijar deja de existir', async () => {
    // Esto es lo que hace que el prefijo sea real y no decorativo. Si /health
    // siguiera respondiendo, la sonda de Kubernetes acertaria apuntando al sitio
    // equivocado y el 404 del publico no lo veria nadie.
    expect((await fetch(`${baseUrl}/health`)).status).toBe(404);
    expect((await fetch(`${baseUrl}/`)).status).toBe(404);
  });

  it('las cabeceras de seguridad cubren tambien las rutas prefijadas', async () => {
    const response = await fetch(`${baseUrl}/node/health`);
    expect(response.headers.get('x-content-type-options')).toBe('nosniff');
    expect(response.headers.get('cross-origin-resource-policy')).toBe('same-origin');
    expect(response.headers.get('cache-control')).toBe('no-store');
  });
});
