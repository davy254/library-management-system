const LIBRARY_TIME_ZONE = 'Africa/Nairobi'

export function formatLibraryDate(iso) {
  return new Date(iso).toLocaleDateString(undefined, {
    timeZone: LIBRARY_TIME_ZONE,
    weekday: 'short',
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  })
}

export function formatLibraryTime(iso) {
  return new Date(iso).toLocaleTimeString('en-GB', {
    timeZone: LIBRARY_TIME_ZONE,
    hour: '2-digit',
    minute: '2-digit',
  })
}