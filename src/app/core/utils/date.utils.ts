import { ArchiveMonth, ArchiveYear, Memory } from '../models/memory.models';

const monthFormatter = new Intl.DateTimeFormat('es-ES', { month: 'long' });
const monthYearFormatter = new Intl.DateTimeFormat('es-ES', {
  month: 'long',
  year: 'numeric',
});
const dateFormatter = new Intl.DateTimeFormat('es-ES', {
  day: 'numeric',
  month: 'long',
  year: 'numeric',
});
const dayFormatter = new Intl.DateTimeFormat('es-ES', {
  day: 'numeric',
});
const dayMonthFormatter = new Intl.DateTimeFormat('es-ES', {
  day: 'numeric',
  month: 'long',
});

const toUtcDate = (value: string): Date => {
  const [year, month, day] = value.split('-').map(Number);
  return new Date(Date.UTC(year, month - 1, day, 12));
};

const toDateKey = (value: Date): string => {
  const year = value.getUTCFullYear();
  const month = `${value.getUTCMonth() + 1}`.padStart(2, '0');
  const day = `${value.getUTCDate()}`.padStart(2, '0');
  return `${year}-${month}-${day}`;
};

export const formatMemoryDate = (value: string): string =>
  dateFormatter.format(toUtcDate(value));

export const formatMemoryDateRange = (startDate: string, endDate: string): string => {
  if (startDate === endDate) {
    return formatMemoryDate(startDate);
  }

  const start = toUtcDate(startDate);
  const end = toUtcDate(endDate);

  if (start.getUTCFullYear() === end.getUTCFullYear() && start.getUTCMonth() === end.getUTCMonth()) {
    return `${dayFormatter.format(start)} al ${dateFormatter.format(end)}`;
  }

  if (start.getUTCFullYear() === end.getUTCFullYear()) {
    return `${dayMonthFormatter.format(start)} al ${dateFormatter.format(end)}`;
  }

  return `${dateFormatter.format(start)} al ${dateFormatter.format(end)}`;
};

export const formatMonthYear = (value: string): string =>
  monthYearFormatter.format(new Date(`${value}-01T12:00:00`));

export const formatMonthLabel = (year: number, month: number): string =>
  monthFormatter.format(new Date(Date.UTC(year, month - 1, 1)));

export const isDateWithinRange = (value: string, startDate: string, endDate: string): boolean =>
  value >= startDate && value <= (endDate >= startDate ? endDate : startDate);

export const expandDateRange = (startDate: string, endDate: string): string[] => {
  const dates: string[] = [];
  const cursor = toUtcDate(startDate);
  const end = toUtcDate(endDate >= startDate ? endDate : startDate);

  while (cursor <= end) {
    dates.push(toDateKey(cursor));
    cursor.setUTCDate(cursor.getUTCDate() + 1);
  }

  return dates;
};

export const buildArchive = (memories: Memory[]): ArchiveYear[] => {
  const yearMap = new Map<number, Map<number, Map<string, Memory[]>>>();
  const yearMemoryIds = new Map<number, Set<string>>();
  const monthMemoryIds = new Map<number, Map<number, Set<string>>>();

  for (const memory of memories) {
    const rangeDates = expandDateRange(memory.date, memory.endDate);

    for (const dateKey of rangeDates) {
      const date = toUtcDate(dateKey);
      const year = date.getUTCFullYear();
      const month = date.getUTCMonth() + 1;

      if (!yearMap.has(year)) {
        yearMap.set(year, new Map());
      }

      if (!yearMemoryIds.has(year)) {
        yearMemoryIds.set(year, new Set());
      }

      const monthMap = yearMap.get(year)!;

      if (!monthMap.has(month)) {
        monthMap.set(month, new Map());
      }

      if (!monthMemoryIds.has(year)) {
        monthMemoryIds.set(year, new Map());
      }

      const yearMonthMemoryIds = monthMemoryIds.get(year)!;

      if (!yearMonthMemoryIds.has(month)) {
        yearMonthMemoryIds.set(month, new Set());
      }

      const dayMap = monthMap.get(month)!;

      if (!dayMap.has(dateKey)) {
        dayMap.set(dateKey, []);
      }

      dayMap.get(dateKey)!.push(memory);
      yearMemoryIds.get(year)!.add(memory.id);
      yearMonthMemoryIds.get(month)!.add(memory.id);
    }
  }

  return [...yearMap.entries()]
    .sort(([left], [right]) => right - left)
    .map(([year, months]): ArchiveYear => {
      const monthItems = [...months.entries()]
        .sort(([left], [right]) => right - left)
        .map(([month, days]): ArchiveMonth => {
          const dayItems = [...days.entries()]
            .sort(([left], [right]) => right.localeCompare(left))
            .map(([date, dayMemories]) => ({
              date,
              day: Number(date.split('-')[2]),
              memories: [...dayMemories].sort((left, right) =>
                right.createdAt.localeCompare(left.createdAt),
              ),
            }));
          const coverMemory =
            dayItems[0]?.memories.find((memory) => memory.coverUrl) ?? dayItems[0]?.memories[0] ?? null;
          const coverUrl = coverMemory?.coverUrl ?? coverMemory?.photos[0]?.signedUrl ?? null;
          const coverMimeType =
            coverMemory?.coverMimeType ?? coverMemory?.photos[0]?.mimeType ?? null;

          return {
            month,
            label: formatMonthLabel(year, month),
            coverUrl,
            coverMimeType,
            count: monthMemoryIds.get(year)?.get(month)?.size ?? 0,
            days: dayItems,
          };
        });

      return {
        year,
        totalCount: yearMemoryIds.get(year)?.size ?? 0,
        months: monthItems,
      };
    });
};
