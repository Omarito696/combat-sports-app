import { createHash } from 'node:crypto';

export function idFor(type, id) {
  if (id == null) throw new Error('Provider record is missing its ID.');
  const hash = createHash('sha256').update(`ufcalendar:${type}:${id}`).digest('hex');
  return `${hash.slice(0, 8)}-${hash.slice(8, 12)}-8${hash.slice(13, 16)}-a${hash.slice(17, 20)}-${hash.slice(20, 32)}`;
}
