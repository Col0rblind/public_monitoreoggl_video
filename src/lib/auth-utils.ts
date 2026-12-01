const DEFAULT_DOMAIN = 'monitoreo.app';

/**
 * Normaliza un correo o nombre de usuario para autenticación.
 * Si no contiene '@', agrega automáticamente '@monitoreo.app'.
 */
export function normalizeLoginEmail(raw: unknown): string {
  const value = String(raw ?? '').trim().toLowerCase();
  if (!value || value.includes('@')) return value;
  return `${value}@${DEFAULT_DOMAIN}`;
}
