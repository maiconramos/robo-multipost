import { redactSecrets } from './error.summary';

/** A short diagnostic only, never a response body, request object or signed URL. */
export function publicErrorMessage(value: unknown): string | null {
  if (typeof value !== 'string' || !value.trim() || /^[\s]*[<{\[]/.test(value))
    return null;
  return redactSecrets(value.slice(0, 8000))
    .replace(/\bBasic\s+[A-Za-z0-9+/=]+/gi, 'Basic [redacted]')
    .replace(
      /\b([A-Za-z0-9_-]*(?:token|secret|password|passwd|api_?key|apikey|credential|signature)[A-Za-z0-9_-]*|authorization|auth|key)\s*:\s*[^\s,;}'\"]+/gi,
      '$1: [redacted]'
    )
    .replace(/https?:\/\/[^\s<>"']+/gi, '[URL omitida]')
    .replace(/\b[^\s@]+@[^\s@]+\.[^\s@]+/g, '[email omitido]')
    .replace(/[A-Za-z0-9+/=_-]{80,}/g, '[dados omitidos]')
    .replace(/[\x00-\x1f\x7f]+/g, ' ')
    .slice(0, 500);
}
