import { Writable } from 'node:stream';
import { describe, expect, it } from 'vitest';
import {
  APP_DESCRIPTION,
  APP_NAME,
  APP_VERSION,
  PathloomError,
  createLogger,
  formatAppVersion,
} from '../src/index.js';

describe('@pathloom/shared', () => {
  it('exposes application constants and version formatter', () => {
    expect(APP_NAME).toBe('Pathloom');
    expect(APP_VERSION).toBe('0.1.0');
    expect(APP_DESCRIPTION).toBe('Local-first code intelligence platform');
    expect(formatAppVersion()).toBe('Pathloom v0.1.0');
    expect(formatAppVersion('1.2.3')).toBe('Pathloom v1.2.3');
  });

  it('creates PathloomError with code and cause', () => {
    const rootCause = new Error('disk failure');
    const error = new PathloomError('failed to load', 'LOAD_FAILED', { cause: rootCause });

    expect(error).toBeInstanceOf(Error);
    expect(error).toBeInstanceOf(PathloomError);
    expect(error.name).toBe('PathloomError');
    expect(error.message).toBe('failed to load');
    expect(error.code).toBe('LOAD_FAILED');
    expect(error.cause).toBe(rootCause);
  });

  it('creates a structured pino logger writing JSON records', () => {
    const chunks: string[] = [];
    const destination = new Writable({
      write(chunk: Buffer, _encoding, callback) {
        chunks.push(chunk.toString('utf8'));
        callback();
      },
    });

    const logger = createLogger({
      name: 'pathloom-test',
      level: 'info',
      destination,
    });

    logger.info({ component: 'shared' }, 'logger initialized');

    expect(chunks).toHaveLength(1);
    const parsed = JSON.parse(chunks[0] ?? '{}') as Record<string, unknown>;
    expect(parsed['name']).toBe('pathloom-test');
    expect(parsed['component']).toBe('shared');
    expect(parsed['msg']).toBe('logger initialized');
  });
});
