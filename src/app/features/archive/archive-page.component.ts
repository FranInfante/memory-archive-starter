import {
  ChangeDetectionStrategy,
  Component,
  PLATFORM_ID,
  computed,
  effect,
  inject,
  signal,
} from '@angular/core';
import { isPlatformBrowser } from '@angular/common';
import { RouterLink } from '@angular/router';
import { MemoriesService } from '../../core/services/memories.service';
import { ToastService } from '../../core/services/toast.service';
import { buildArchive } from '../../core/utils/date.utils';
import { isVideoMimeType } from '../../core/utils/media.utils';
import { EmptyStateComponent } from '../../shared/ui/empty-state.component';
import { LoadingIndicatorComponent } from '../../shared/ui/loading-indicator.component';
import { WEEKDAY_LABELS, buildCalendarMonthView } from './archive-calendar.utils';

@Component({
  selector: 'app-archive-page',
  imports: [RouterLink, EmptyStateComponent, LoadingIndicatorComponent],
  templateUrl: './archive-page.component.html',
  styleUrl: './archive-page.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ArchivePageComponent {
  private static readonly backgroundRotationMs = 10000;
  private readonly platformId = inject(PLATFORM_ID);
  private readonly memoriesService = inject(MemoriesService);
  private readonly toast = inject(ToastService);
  private readonly isBrowser = isPlatformBrowser(this.platformId);

  protected readonly loading = this.memoriesService.loading;
  protected readonly memories = this.memoriesService.memories;
  protected readonly archive = computed(() => buildArchive(this.memories()));
  protected readonly selectedYear = signal<number | null>(null);
  protected readonly backgroundMonthIndex = signal(0);
  protected readonly totalMemories = computed(() => this.memories().length);
  protected readonly totalMedia = computed(() =>
    this.memories().reduce((total, memory) => total + memory.photos.length, 0),
  );
  protected readonly isVideoMimeType = isVideoMimeType;
  protected readonly weekdayLabels = WEEKDAY_LABELS;
  protected readonly activeYear = computed(
    () => this.archive().find((entry) => entry.year === this.selectedYear()) ?? this.archive()[0] ?? null,
  );
  protected readonly activeYearIndex = computed(() =>
    this.archive().findIndex((entry) => entry.year === this.selectedYear()),
  );
  protected readonly canPickNewerYear = computed(() => this.activeYearIndex() > 0);
  protected readonly canPickOlderYear = computed(() => {
    const index = this.activeYearIndex();
    return index >= 0 && index < this.archive().length - 1;
  });
  protected readonly calendarMonths = computed(() => {
    const year = this.activeYear();

    if (!year) {
      return [];
    }

    const monthsByNumber = new Map(year.months.map((entry) => [entry.month, entry]));

    return Array.from({ length: 12 }, (_, index) =>
      buildCalendarMonthView(year.year, index + 1, monthsByNumber.get(index + 1)),
    );
  });
  protected readonly backgroundMonths = computed(() =>
    this.calendarMonths().filter((month) => Boolean(month.coverUrl)),
  );
  protected readonly activeBackgroundMonth = computed(() => {
    const months = this.backgroundMonths();

    if (!months.length) {
      return null;
    }

    return months[this.backgroundMonthIndex() % months.length] ?? months[0];
  });
  protected readonly yearViewMonthLink = computed(() => {
    const year = this.activeYear();

    if (!year) {
      return null;
    }

    return year.months[0]?.month ?? new Date().getMonth() + 1;
  });

  constructor() {
    effect(() => {
      const years = this.archive();
      const currentYear = this.selectedYear();

      if (!years.length) {
        return;
      }

      if (!currentYear || !years.some((year) => year.year === currentYear)) {
        this.selectedYear.set(years[0].year);
      }
    });

    effect((onCleanup) => {
      if (!this.isBrowser) {
        return;
      }

      const months = this.backgroundMonths();

      if (!months.length) {
        this.backgroundMonthIndex.set(0);
        return;
      }

      this.backgroundMonthIndex.set(0);

      if (months.length === 1) {
        return;
      }

      const intervalId = window.setInterval(() => {
        this.backgroundMonthIndex.update((index) => (index + 1) % months.length);
      }, ArchivePageComponent.backgroundRotationMs);

      onCleanup(() => window.clearInterval(intervalId));
    });

    void this.loadArchive();
  }

  protected pickYear(year: number): void {
    if (this.selectedYear() === year) {
      return;
    }

    this.selectedYear.set(year);
    this.backgroundMonthIndex.set(0);
  }

  protected pickOlderYear(): void {
    this.shiftYear(1);
  }

  protected pickNewerYear(): void {
    this.shiftYear(-1);
  }

  private async loadArchive(): Promise<void> {
    try {
      await this.memoriesService.ensureLoaded();
    } catch {
      this.toast.error(
        'No se pudo cargar el archivo',
        this.memoriesService.lastError() ?? 'Revisa la configuracion de Supabase.',
      );
    }
  }

  private shiftYear(direction: -1 | 1): void {
    const currentIndex = this.activeYearIndex();

    if (currentIndex === -1) {
      return;
    }

    const targetYear = this.archive()[currentIndex + direction];

    if (targetYear) {
      this.pickYear(targetYear.year);
    }
  }
}
