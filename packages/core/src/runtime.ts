import {
  APP_DESCRIPTION,
  APP_NAME,
  APP_VERSION,
  createLogger,
  type AppMetadata,
  type LogLevel,
  type Logger,
} from '@pathloom/shared';

export interface RuntimeOptions {
  readonly logLevel?: LogLevel;
}

export interface RuntimeContext {
  readonly metadata: AppMetadata;
  readonly logger: Logger;
}

export function getAppMetadata(): AppMetadata {
  return {
    name: APP_NAME,
    version: APP_VERSION,
    description: APP_DESCRIPTION,
  };
}

export function createRuntimeContext(options: RuntimeOptions = {}): RuntimeContext {
  const metadata = getAppMetadata();
  const logger = createLogger({
    name: metadata.name.toLowerCase(),
    level: options.logLevel ?? 'info',
  });

  return {
    metadata,
    logger,
  };
}
