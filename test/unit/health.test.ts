import { describe, expect, it } from 'vitest';
import { loadConfig } from '../../src/config.js';
import { buildHealthPayload } from '../../src/routes/health.js';

describe('buildHealthPayload', () => {
  const config = loadConfig({ APP_VERSION: '2.0.0', COMMIT_SHA: 'deadbeef' });
  const now = new Date('2026-12-18T10:00:00.000Z');

  it('reporta estado ok', () => {
    expect(buildHealthPayload(config, 12.9, now).status).toBe('ok');
  });

  it('trunca el uptime a segundos enteros', () => {
    expect(buildHealthPayload(config, 12.9, now).uptimeSeconds).toBe(12);
  });

  it('incluye version y commit para trazabilidad', () => {
    expect(buildHealthPayload(config, 1, now)).toMatchObject({
      version: '2.0.0',
      commit: 'deadbeef',
      timestamp: '2026-12-18T10:00:00.000Z',
    });
  });
});
