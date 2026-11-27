/** Normalisasirelationship ID dari dokumen Payload (string atau objek). */
export function relationID(value: unknown): string | null {
  if (value === null || value === undefined || value === '') return null
  if (typeof value === 'object') {
    const id = (value as { id?: unknown }).id
    return id === null || id === undefined || id === '' ? null : String(id)
  }
  return String(value)
}
