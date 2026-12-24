export const APP_NAME = 'Pathloom';
export const APP_VERSION = '0.1.0';
export const APP_DESCRIPTION = 'Local-first code intelligence platform';

export function formatAppVersion(version: string = APP_VERSION): string {
  return `${APP_NAME} v${version}`;
}
