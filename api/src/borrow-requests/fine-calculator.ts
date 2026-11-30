const MS_PER_DAY = 24 * 60 * 60 * 1000;

/**
 * Calculates the fine for a book returned after its due date.
 *
 * - Returned on or before the due date: 0.
 * - Every started day late counts as a full day.
 * - The result is a whole number of currency units (KES).
 */
export function calculateFine(
  dueDate: Date,
  returnDate: Date,
  ratePerDay: number,
): number {
  if (Number.isNaN(dueDate.getTime()) || Number.isNaN(returnDate.getTime())) {
    throw new RangeError('dueDate and returnDate must be valid dates');
  }
  if (!Number.isInteger(ratePerDay) || ratePerDay < 0) {
    throw new RangeError('ratePerDay must be a non-negative whole number');
  }

  const lateMs = returnDate.getTime() - dueDate.getTime();
  if (lateMs <= 0) {
    return 0;
  }

  const daysLate = Math.ceil(lateMs / MS_PER_DAY);
  return daysLate * ratePerDay;
}