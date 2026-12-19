/**
 * Logger JSON mínimo. No se usa una librería externa para mantener la superficie
 * de dependencias (y por tanto el riesgo de SCA) lo más pequeña posible.
 */
type Level = 'info' | 'warn' | 'error';

function emit(level: Level, message: string, fields: Record<string, unknown>): void {
  const line = JSON.stringify({
    level,
    message,
    timestamp: new Date().toISOString(),
    ...fields,
  });
  if (level === 'error') {
    process.stderr.write(`${line}\n`);
  } else {
    process.stdout.write(`${line}\n`);
  }
}

export const logger = {
  info: (message: string, fields: Record<string, unknown> = {}): void =>
    emit('info', message, fields),
  warn: (message: string, fields: Record<string, unknown> = {}): void =>
    emit('warn', message, fields),
  error: (message: string, fields: Record<string, unknown> = {}): void =>
    emit('error', message, fields),
};
