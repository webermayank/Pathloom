import pino, { type Logger, type DestinationStream } from 'pino';
import type { LogLevel } from './types.js';

export type { Logger };

export interface LoggerOptions {
  readonly name?: string;
  readonly level?: LogLevel;
  readonly destination?: DestinationStream;
}

export function createLogger(options: LoggerOptions = {}): Logger {
  const pinoOptions: pino.LoggerOptions = {
    name: options.name ?? 'pathloom',
    level: options.level ?? 'info',
  };

  return options.destination ? pino(pinoOptions, options.destination) : pino(pinoOptions);
}
