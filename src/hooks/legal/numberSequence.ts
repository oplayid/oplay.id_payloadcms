/**
 * Serialisasi generator nomor dalam satu proses server. Ini bukan jaminan
 * atomik lintas instance: unique index pada field nomor tetap menjadi
 * perlindungan terakhir, sehingga race antar instance menghasilkan penolakan
 * duplikat, bukan dua dokumen dengan nomor sama.
 */
const queues = new Map<string, Promise<void>>()

export async function withSequenceLock<T>(key: string, task: () => Promise<T>): Promise<T> {
  const previous = queues.get(key) ?? Promise.resolve()
  let release!: () => void
  const gate = new Promise<void>((resolve) => {
    release = resolve
  })
  const chained = previous.catch(() => undefined).then(() => gate)
  queues.set(key, chained)

  await previous.catch(() => undefined)
  try {
    return await task()
  } finally {
    release()
    if (queues.get(key) === chained) queues.delete(key)
  }
}
