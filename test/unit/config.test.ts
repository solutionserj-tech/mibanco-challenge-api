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

  it('sin BASE_PATH la aplicacion sirve en la raiz', () => {
    // El caso normal: un despliegue que no se publica hacia fuera no tiene
    // prefijo, y el comportamiento tiene que ser el de siempre.
    expect(loadConfig({}).basePath).toBe('');
    expect(loadConfig({ BASE_PATH: '' }).basePath).toBe('');
    expect(loadConfig({ BASE_PATH: '   ' }).basePath).toBe('');
  });

  it('un BASE_PATH de una sola barra es la raiz dicha de otra forma', () => {
    expect(loadConfig({ BASE_PATH: '/' }).basePath).toBe('');
  });

  it('normaliza la barra final del BASE_PATH', () => {
    // Express la compondria con la del router y daria "/node//".
    expect(loadConfig({ BASE_PATH: '/node/' }).basePath).toBe('/node');
    expect(loadConfig({ BASE_PATH: '/node' }).basePath).toBe('/node');
  });

  it('rechaza un BASE_PATH que no empieza por barra', () => {
    // Un prefijo relativo no significa nada en una URL, y dejarlo pasar montaria
    // las rutas en un sitio que nadie puede pedir.
    expect(() => loadConfig({ BASE_PATH: 'node' })).toThrow(/BASE_PATH invalido/);
  });
});
