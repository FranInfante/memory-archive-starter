import {
  ChangeDetectionStrategy,
  Component,
  computed,
  effect,
  inject,
} from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { MemoriesService } from '../../core/services/memories.service';
import { ToastService } from '../../core/services/toast.service';
import { buildArchive, formatMonthLabel } from '../../core/utils/date.utils';
import { isVideoMimeType } from '../../core/utils/media.utils';
import { EmptyStateComponent } from '../../shared/ui/empty-state.component';
import { LoadingIndicatorComponent } from '../../shared/ui/loading-indicator.component';
import { WEEKDAY_LABELS, buildCalendarMonthView } from './archive-calendar.utils';
import { MemorySummaryCardComponent } from './components/memory-summary-card.component';

interface ArchiveMonthTarget {
  year: number;
  month: number;
  numberLabel: string;
  label: string;
}

const dayFormatter = new Intl.DateTimeFormat('es-ES', {
  weekday: 'long',
  day: 'numeric',
  month: 'long',
});

const toArchiveMonthTarget = (year: number, month: number): ArchiveMonthTarget => ({
  year,
  month,
  numberLabel: month.toString().padStart(2, '0'),
  label: formatMonthLabel(year, month),
});

@Component({
  selector: 'app-archive-month-page',
  imports: [RouterLink, EmptyStateComponent, LoadingIndicatorComponent, MemorySummaryCardComponent],
  templateUrl: './archive-month-page.component.html',
  styleUrl: './archive-month-page.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ArchiveMonthPageComponent {
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  private readonly memoriesService = inject(MemoriesService);
  private readonly toast = inject(ToastService);
  private readonly routeParams = toSignal(this.route.paramMap, {
    initialValue: this.route.snapshot.paramMap,
  });

  protected readonly loading = this.memoriesService.loading;
  protected readonly memories = this.memoriesService.memories;
  protected readonly archive = computed(() => buildArchive(this.memories()));
  protected readonly currentMonth = computed<ArchiveMonthTarget | null>(() => {
    const year = Number(this.routeParams().get('year'));
    const month = Number(this.routeParams().get('month'));

    if (!Number.isInteger(year) || !Number.isInteger(month) || month < 1 || month > 12) {
      return null;
    }

    return toArchiveMonthTarget(year, month);
  });
  protected readonly activeYear = computed(() => {
    const currentMonth = this.currentMonth();
    return currentMonth
      ? this.archive().find((entry) => entry.year === currentMonth.year) ?? null
      : null;
  });
  protected readonly activeArchiveMonth = computed(() => {
    const currentMonth = this.currentMonth();
    return currentMonth
      ? this.activeYear()?.months.find((entry) => entry.month === currentMonth.month) ?? null
      : null;
  });
  protected readonly calendarMonth = computed(() => {
    const currentMonth = this.currentMonth();

    if (!currentMonth) {
      return null;
    }

    return buildCalendarMonthView(
      currentMonth.year,
      currentMonth.month,
      this.activeArchiveMonth() ?? undefined,
    );
  });
  protected readonly orderedDays = computed(() =>
    [...(this.activeArchiveMonth()?.days ?? [])].sort((left, right) =>
      left.date.localeCompare(right.date),
    ),
  );
  protected readonly monthCount = computed(() => this.activeArchiveMonth()?.count ?? 0);
  protected readonly activeDaysCount = computed(() => this.activeArchiveMonth()?.days.length ?? 0);
  protected readonly coverUrl = computed(
    () =>
      this.activeArchiveMonth()?.coverUrl ??
      this.orderedDays()[0]?.memories[0]?.coverUrl ??
      this.orderedDays()[0]?.memories[0]?.photos[0]?.signedUrl ??
      null,
  );
  protected readonly coverMimeType = computed(
    () =>
      this.activeArchiveMonth()?.coverMimeType ??
      this.orderedDays()[0]?.memories[0]?.coverMimeType ??
      this.orderedDays()[0]?.memories[0]?.photos[0]?.mimeType ??
      null,
  );
  protected readonly navigableMonths = computed(() =>
    [...this.archive()]
      .sort((left, right) => left.year - right.year)
      .flatMap((entry) =>
        Array.from({ length: 12 }, (_, index) => toArchiveMonthTarget(entry.year, index + 1)),
      ),
  );
  protected readonly currentMonthIndex = computed(() => {
    const currentMonth = this.currentMonth();

    if (!currentMonth) {
      return -1;
    }

    return this.navigableMonths().findIndex(
      (entry) => entry.year === currentMonth.year && entry.month === currentMonth.month,
    );
  });
  protected readonly previousMonth = computed(() => {
    const index = this.currentMonthIndex();
    return index > 0 ? this.navigableMonths()[index - 1] : null;
  });
  protected readonly nextMonth = computed(() => {
    const index = this.currentMonthIndex();
    return index >= 0 && index < this.navigableMonths().length - 1
      ? this.navigableMonths()[index + 1]
      : null;
  });
  protected readonly weekdayLabels = WEEKDAY_LABELS;
  protected readonly isVideoMimeType = isVideoMimeType;
  protected readonly daySectionId = (value: string): string => `day-${value}`;
  protected readonly formatDayLabel = (value: string): string =>
    dayFormatter.format(new Date(`${value}T12:00:00`));
  constructor() {
    effect(() => {
      const archive = this.archive();

      if (!archive.length) {
        return;
      }

      const currentMonth = this.currentMonth();

      if (!currentMonth || !archive.some((entry) => entry.year === currentMonth.year)) {
        void this.router.navigate(['/archive']);
      }
    });

    void this.loadArchive();
  }

  private async loadArchive(): Promise<void> {
    try {
      await this.memoriesService.ensureLoaded();
    } catch {
      this.toast.error(
        'No se pudo cargar el mes',
        this.memoriesService.lastError() ?? 'Revisa la configuracion de Supabase.',
      );
    }
  }
}
