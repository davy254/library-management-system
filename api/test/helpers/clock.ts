// Freeze only the clock (Date); promises and timers keep working normally.
const REAL_EXCEPT_DATE = [
  'hrtime',
  'nextTick',
  'performance',
  'queueMicrotask',
  'requestAnimationFrame',
  'cancelAnimationFrame',
  'requestIdleCallback',
  'cancelIdleCallback',
  'setImmediate',
  'clearImmediate',
  'setInterval',
  'clearInterval',
  'setTimeout',
  'clearTimeout',
] as const;

export function freezeClock(now: Date) {
  jest.useFakeTimers({ now, doNotFake: [...REAL_EXCEPT_DATE] });
}

export function unfreezeClock() {
  jest.useRealTimers();
}