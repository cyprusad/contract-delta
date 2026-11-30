import type { DayCountingPolicy } from '@/lib/dates';

// DECISION: Keep the plan's unconfirmed calendar-day, roll-forward default configurable.
export const DAY_COUNTING_POLICY: DayCountingPolicy = {
  relativeDayType: 'calendar',
  rollForwardNonBusinessDay: true,
};
