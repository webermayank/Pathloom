import { describe, expect, it } from 'vitest';
import { createRuntimeContext, getAppMetadata } from '../src/index.js';

describe('@pathloom/core', () => {
  it('returns application metadata', () => {
    const metadata = getAppMetadata();

    expect(metadata).toEqual({
      name: 'Pathloom',
      version: '0.1.0',
      description: 'Local-first code intelligence platform',
    });
  });

  it('creates a runtime context with metadata and logger', () => {
    const context = createRuntimeContext({ logLevel: 'silent' });

    expect(context.metadata.name).toBe('Pathloom');
    expect(context.metadata.version).toBe('0.1.0');
    expect(context.logger.level).toBe('silent');
  });
});
