import { ApplicationRef, DestroyRef, Injectable, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { SwUpdate, VersionReadyEvent } from '@angular/service-worker';
import { EMPTY, from, fromEvent, merge, timer } from 'rxjs';
import { catchError, exhaustMap, filter, first, mapTo, switchMap } from 'rxjs/operators';

const UPDATE_CHECK_INTERVAL_MS = 60_000;

@Injectable({
  providedIn: 'root',
})
export class AppUpdateService {
  private readonly appRef = inject(ApplicationRef);
  private readonly destroyRef = inject(DestroyRef);
  private readonly updates = inject(SwUpdate);

  readonly updateAvailable = signal(false);
  readonly applyingUpdate = signal(false);

  constructor() {
    if (!this.updates.isEnabled) {
      return;
    }

    this.listenForVersionReady();
    this.listenForUnrecoverableState();
    this.scheduleUpdateChecks();
  }

  private listenForVersionReady(): void {
    this.updates.versionUpdates
      .pipe(
        filter(
          (event): event is VersionReadyEvent => event.type === 'VERSION_READY',
        ),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe(() => {
        this.updateAvailable.set(true);
      });
  }

  private listenForUnrecoverableState(): void {
    this.updates.unrecoverable
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe(() => {
        window.location.reload();
      });
  }

  async applyPendingUpdate(): Promise<void> {
    if (!this.updates.isEnabled || this.applyingUpdate()) {
      return;
    }

    this.applyingUpdate.set(true);

    try {
      await this.updates.activateUpdate();
    } finally {
      window.location.reload();
    }
  }

  private scheduleUpdateChecks(): void {
    this.appRef.isStable
      .pipe(
        first((isStable) => isStable),
        switchMap(() =>
          merge(
            timer(0, UPDATE_CHECK_INTERVAL_MS),
            fromEvent(window, 'focus').pipe(mapTo(null)),
            fromEvent(document, 'visibilitychange').pipe(
              filter(() => document.visibilityState === 'visible'),
              mapTo(null),
            ),
          ),
        ),
        exhaustMap(() =>
          from(this.updates.checkForUpdate()).pipe(
            catchError(() => EMPTY),
          ),
        ),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe();
  }
}
