import { IsInt, IsISO8601, Matches, Min } from 'class-validator';

const WITH_TIME_ZONE =
  /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(:\d{2}(\.\d+)?)?(Z|[+-]\d{2}:\d{2})$/;
const EXAMPLE = 'an ISO 8601 date-time with a time zone, e.g. 2026-12-05T10:00:00+03:00';

export class CreateBookingDto {
  @IsInt()
  @Min(1)
  spaceId: number;

  @IsISO8601({ strict: true })
  @Matches(WITH_TIME_ZONE, { message: `startsAt must be ${EXAMPLE}` })
  startsAt: string;

  @IsISO8601({ strict: true })
  @Matches(WITH_TIME_ZONE, { message: `endsAt must be ${EXAMPLE}` })
  endsAt: string;
}