import { afterEach, describe, expect, it, vi } from 'vitest';
import { logger } from '../../src/logger.js';

function captureStdout(): { lines: string[]; restore: () => void } {
  const lines: string[] = [];
  const spy = vi.spyOn(process.stdout, 'write').mockImplementation((chunk) => {
    lines.push(String(chunk));
    return true;
  });
  return { lines, restore: () => spy.mockRestore() };
}

function captureStderr(): { lines: string[]; restore: () => void } {
  const lines: string[] = [];
  const spy = vi.spyOn(process.stderr, 'write').mockImplementation((chunk) => {
    lines.push(String(chunk));
    return true;
  });
  return { lines, restore: () => spy.mockRestore() };
}

afterEach(() => {
  vi.restoreAllMocks();
});

describe('logger', () => {
  it('emite JSON de una linea con nivel, mensaje y timestamp', () => {
    const { lines, restore } = captureStdout();
    logger.info('server_started', { port: 3000 });
    restore();

    expect(lines).toHaveLength(1);
    expect(lines[0]?.endsWith('\n')).toBe(true);
    const parsed = JSON.parse(lines[0] as string);
    expect(parsed).toMatchObject({ level: 'info', message: 'server_started', port: 3000 });
    expect(Date.parse(parsed.timestamp)).not.toBeNaN();
  });

  it('envia warn a stdout', () => {
    const { lines, restore } = captureStdout();
    logger.warn('degradado');
    restore();
    expect(JSON.parse(lines[0] as string).level).toBe('warn');
  });

  it('envia error a stderr', () => {
    const { lines, restore } = captureStderr();
    logger.error('fallo', { error: 'boom' });
    restore();
    expect(JSON.parse(lines[0] as string)).toMatchObject({ level: 'error', error: 'boom' });
  });
});
