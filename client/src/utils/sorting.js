export const SORT_OPTIONS = [
  { value: 'title-asc', label: 'Title (A–Z)' },
  { value: 'title-desc', label: 'Title (Z–A)' },
  { value: 'author-asc', label: 'Author (A–Z)' },
  { value: 'author-desc', label: 'Author (Z–A)' },
]

const compareText = (a, b) =>
  a.localeCompare(b, undefined, { sensitivity: 'base' })

export function sortBooks(books, sortBy) {
  if (!SORT_OPTIONS.some((option) => option.value === sortBy)) {
    return books
  }

  const [field, direction] = sortBy.split('-')
  const factor = direction === 'desc' ? -1 : 1

  return [...books].sort((a, b) => {
    const primary = compareText(a[field], b[field]) * factor
    return primary !== 0 ? primary : compareText(a.title, b.title)
  })
}