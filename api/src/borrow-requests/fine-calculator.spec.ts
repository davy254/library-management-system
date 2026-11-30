import { calculateFine } from './fine-calculator';

const HOUR = 60 * 60 * 1000;
const DAY = 24 * HOUR;
const RATE = 20;

const due = new Date('2026-12-14T10:00:00.000Z');
const returnedAfter = (ms: number) => new Date(due.getTime() + ms);

describe('calculateFine', () => {
  describe('on-time returns', () => {
    it('charges nothing when returned before the due date', () => {
      expect(calculateFine(due, returnedAfter(-2 * DAY), RATE)).toBe(0);
    });

    it('charges nothing when returned exactly at the due time', () => {
      expect(calculateFine(due, returnedAfter(0), RATE)).toBe(0);
    });
  });

  describe('late returns', () => {
    it.each<[string, number, number]>([
      ['1 millisecond late', 1, 1],
      ['3 hours late', 3 * HOUR, 1],
      ['exactly 1 day late', DAY, 1],
      ['1 day and 1 hour late', DAY + HOUR, 2],
      ['exactly 3 days late', 3 * DAY, 3],
      ['10 days late', 10 * DAY, 10],
    ])('%s charges %i day(s)', (_label, lateMs, daysCharged) => {
      expect(calculateFine(due, returnedAfter(lateMs), RATE)).toBe(
        daysCharged * RATE,
      );
    });

    it('scales with the daily rate', () => {
      expect(calculateFine(due, returnedAfter(2 * DAY), 50)).toBe(100);
    });

    it('charges nothing when the rate is zero', () => {
      expect(calculateFine(due, returnedAfter(5 * DAY), 0)).toBe(0);
    });
  });

  describe('invalid input', () => {
    it('rejects an invalid due date', () => {
      expect(() =>
        calculateFine(new Date('not a date'), returnedAfter(DAY), RATE),
      ).toThrow(RangeError);
    });

    it('rejects an invalid return date', () => {
      expect(() => calculateFine(due, new Date('not a date'), RATE)).toThrow(
        RangeError,
      );
    });

    it('rejects a negative rate', () => {
      expect(() => calculateFine(due, returnedAfter(DAY), -5)).toThrow(
        RangeError,
      );
    });

    it('rejects a fractional rate', () => {
      expect(() => calculateFine(due, returnedAfter(DAY), 12.5)).toThrow(
        RangeError,
      );
    });
  });
});