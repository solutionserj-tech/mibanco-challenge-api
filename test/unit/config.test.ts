import { describe, expect, it } from 'vitest';
import { loadConfig } from '../../src/config.js';

describe('loadConfig', () => {
  it('usa el puerto 3000 cuando PORT no esta definido', () => {
    const config = loadConfig({});
    expect(config.port).toBe(3000);
  });

  it('respeta PORT cuando es un entero valido', () => {
    const config = loadConfig({ PORT: '8080' });
    expect(config.port).toBe(8080);
  });

  it('rechaza un PORT no numerico', () => {
    expect(() => loadConfig({ PORT: 'ochenta' })).toThrow(/PORT invalido/);
  });

  it('rechaza un PORT fuera de rango', () => {
    expect(() => loadConfig({ PORT: '70000' })).toThrow(/PORT invalido/);
  });

  it('expone el saludo exacto exigido por el reto', () => {
    expect(loadConfig({}).greeting).toBe('Hola Mibanco Challenge');
  });

  it('no inventa una version cuando APP_VERSION no esta definida', () => {
    // Una imagen mal construida tiene que delatarse en /health. Si la version
    // desconocida se informara como la del momento, el campo serviria para
    // confirmar cualquier cosa y no distinguiria un release de otro.
    expect(loadConfig({}).version).toBe('0.0.0');
  });

  it('propaga metadatos de trazabilidad desde el entorno', () => {
    const config = loadConfig({ APP_VERSION: '1.4.2', COMMIT_SHA: 'abc1234', SERVICE_NAME: 'svc' });
    expect(config).toMatchObject({ version: '1.4.2', commitSha: 'abc1234', serviceName: 'svc' });
  });
});
