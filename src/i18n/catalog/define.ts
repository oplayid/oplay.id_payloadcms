/** Menjaga struktur `en` tetap identik dengan `id` pada setiap namespace. */
export function defineMessages<T extends object>(id: T) {
  return function withEnglish(en: T): { id: T; en: T } {
    return { id, en }
  }
}
