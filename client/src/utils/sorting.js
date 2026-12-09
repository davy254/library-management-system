export const SORT_OPTIONS = [
  { value: 'title-asc', label: 'Title (A–Z)' },
  { value: 'title-desc', label: 'Title (Z–A)' },
  { value: 'author-asc', label: 'Author (A–Z)' },
  { value: 'author-desc', label: 'Author (Z–A)' },
  { value: 'rating-desc', label: 'Top rated' },
]

const compareText = (a, b) =>
  a.localeCompare(b, undefined, { sensitivity: 'base' })

export function sortBooks(books, sortBy) {
  if (!SORT_OPTIONS.some((option) => option.value === sortBy)) {
    return books
  }

  if (sortBy === 'rating-desc') {
    return [...books].sort(
      (a, b) =>
        (b.ratingAverage ?? -1) - (a.ratingAverage ?? -1) ||
        (b.ratingCount ?? 0) - (a.ratingCount ?? 0) ||
        compareText(a.title, b.title),
    )
  }

  const [field, direction] = sortBy.split('-')
  const factor = direction === 'desc' ? -1 : 1

  return [...books].sort((a, b) => {
    const primary = compareText(a[field], b[field]) * factor
    return primary !== 0 ? primary : compareText(a.title, b.title)
  })
}