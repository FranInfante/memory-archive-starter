import { ArchiveMonth } from '../../core/models/memory.models';
import { formatMonthLabel } from '../../core/utils/date.utils';

export const WEEKDAY_LABELS = ['L', 'M', 'X', 'J', 'V', 'S', 'D'];

export interface CalendarDayCell {
  day: number;
  date: string;
  hasMemories: boolean;
  memoryCount: number;
  singleMemoryId: string | null;
  isToday: boolean;
}

export interface CalendarMonthView {
  month: number;
  numberLabel: string;
  label: string;
  count: number;
  activeDaysCount: number;
  coverUrl: string | null;
  coverMimeType: string | null;
  hasMemories: boolean;
  weeks: Array<Array<CalendarDayCell | null>>;
}

const toMondayFirstIndex = (weekday: number): number => (weekday + 6) % 7;

export const buildCalendarMonthView = (
  year: number,
  month: number,
  archiveMonth: ArchiveMonth | undefined,
): CalendarMonthView => {
  const today = new Date();
  const todayYear = today.getFullYear();
  const todayMonth = today.getMonth() + 1;
  const todayDay = today.getDate();

  const daysInMonth = new Date(Date.UTC(year, month, 0)).getUTCDate();
  const startOffset = toMondayFirstIndex(new Date(Date.UTC(year, month - 1, 1)).getUTCDay());
  const monthDays = archiveMonth?.days ?? [];
  const dayCounts = new Map(monthDays.map((day) => [day.day, day.memories.length]));
  const dayMemoryIds = new Map(
    monthDays.map((day) => [day.day, day.memories.length === 1 ? day.memories[0]?.id ?? null : null]),
  );
  const cells: Array<CalendarDayCell | null> = Array.from({ length: startOffset }, () => null);

  for (let day = 1; day <= daysInMonth; day += 1) {
    const memoryCount = dayCounts.get(day) ?? 0;
    cells.push({
      day,
      date: `${year}-${month.toString().padStart(2, '0')}-${day.toString().padStart(2, '0')}`,
      hasMemories: memoryCount > 0,
      memoryCount,
      singleMemoryId: dayMemoryIds.get(day) ?? null,
      isToday: todayYear === year && todayMonth === month && todayDay === day,
    });
  }

  while (cells.length < 42) {
    cells.push(null);
  }

  return {
    month,
    numberLabel: month.toString().padStart(2, '0'),
    label: formatMonthLabel(year, month),
    count: archiveMonth?.count ?? 0,
    activeDaysCount: archiveMonth?.days.length ?? 0,
    coverUrl: archiveMonth?.coverUrl ?? null,
    coverMimeType: archiveMonth?.coverMimeType ?? null,
    hasMemories: Boolean(archiveMonth?.count),
    weeks: Array.from({ length: 6 }, (_, index) => cells.slice(index * 7, index * 7 + 7)),
  };
};
