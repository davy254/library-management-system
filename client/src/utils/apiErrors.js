export function getAuthErrorMessage(err, fallback) {
  if (!err.response) {
    return 'Could not reach the server. Check your connection and try again.'
  }

  const { status, data } = err.response

  if (status === 429) {
    return 'Too many attempts. Please wait a minute and try again.'
  }
  if (status === 401) {
    return 'Invalid email or password.'
  }
  if (status === 409) {
    return 'An account with this email already exists.'
  }
  if (status === 400) {
    const message = Array.isArray(data?.message) ? data.message[0] : data?.message
    return message ?? 'Please check the details you entered.'
  }

  return fallback
}

export function getApiErrorMessage(err, fallback) {
  if (!err.response) {
    return 'Could not reach the server. Check your connection and try again.'
  }

  const { status, data } = err.response

  if (status === 429) {
    return 'Too many attempts. Please wait a minute and try again.'
  }

  const message = Array.isArray(data?.message) ? data.message[0] : data?.message
  if (status >= 400 && status < 500 && typeof message === 'string') {
    return message
  }

  return fallback
}