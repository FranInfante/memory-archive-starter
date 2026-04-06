import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  HostListener,
  computed,
  inject,
  signal,
} from '@angular/core';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { Memory, MemoryPhoto } from '../../core/models/memory.models';
import { MemoriesService } from '../../core/services/memories.service';
import { ToastService } from '../../core/services/toast.service';
import { LoadingIndicatorComponent } from '../../shared/ui/loading-indicator.component';
import { isVideoMimeType } from '../../core/utils/media.utils';

type ViewerTransitionDirection = 'next' | 'previous';
type ViewerDragSettleAction = 'commit' | 'cancel';

const VIEWER_MEDIA_TRANSITION_MS = 260;
const VIEWER_DRAG_COMMIT_RATIO = 0.5;

@Component({
  selector: 'app-fullscreen-photo-page',
  imports: [RouterLink, LoadingIndicatorComponent],
  templateUrl: './fullscreen-photo-page.component.html',
  styleUrl: './fullscreen-photo-page.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class FullscreenPhotoPageComponent {
  private readonly destroyRef = inject(DestroyRef);
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  private readonly memoriesService = inject(MemoriesService);
  private readonly toast = inject(ToastService);

  private readonly memoryId = this.route.snapshot.paramMap.get('memoryId');
  private readonly photoId = this.route.snapshot.paramMap.get('photoId');
  private readonly returnTo = this.route.snapshot.queryParamMap.get('returnTo');

  protected readonly loading = signal(true);
  protected readonly chromeVisible = signal(true);
  protected readonly memory = signal<Memory | null>(null);
  protected readonly currentIndex = signal(0);
  protected readonly dragActive = signal(false);
  protected readonly dragDirection = signal<ViewerTransitionDirection | null>(null);
  protected readonly dragPreviewIndex = signal<number | null>(null);
  protected readonly dragOffsetX = signal(0);
  protected readonly dragSettleAction = signal<ViewerDragSettleAction | null>(null);
  protected readonly currentPhoto = computed(
    () => this.memory()?.photos[this.currentIndex()] ?? null,
  );
  protected readonly dragPreviewPhoto = computed(() => {
    const memory = this.memory();
    const previewIndex = this.dragPreviewIndex();

    if (!memory || previewIndex === null) {
      return null;
    }

    return memory.photos[previewIndex] ?? null;
  });
  protected readonly visiblePhotos = computed(() => {
    const current = this.currentPhoto();
    const preview = this.dragPreviewPhoto();

    if (!current) {
      return [];
    }

    if (!preview || preview.id === current.id) {
      return [current];
    }

    return [current, preview];
  });
  protected readonly isVideoMimeType = isVideoMimeType;
  protected readonly detailQueryParams = this.returnTo ? { returnTo: this.returnTo } : null;

  private activePointerId: number | null = null;
  private dragStartX = 0;
  private dragViewportWidth = 0;
  private dragCommitTargetIndex: number | null = null;
  private ignoreNextStageClick = false;
  private dragSettleTimeoutId: ReturnType<typeof setTimeout> | null = null;

  constructor() {
    this.destroyRef.onDestroy(() => this.clearDrag());
    void this.load();
  }

  protected previous(): void {
    if (this.dragActive() || this.dragSettleAction()) {
      return;
    }

    const memory = this.memory();
    const photoCount = memory?.photos.length ?? 0;

    if (photoCount <= 1) {
      return;
    }

    this.navigateTo((this.currentIndex() - 1 + photoCount) % photoCount, 'previous');
  }

  protected next(): void {
    if (this.dragActive() || this.dragSettleAction()) {
      return;
    }

    const memory = this.memory();
    const photoCount = memory?.photos.length ?? 0;

    if (photoCount <= 1) {
      return;
    }

    this.navigateTo((this.currentIndex() + 1) % photoCount, 'next');
  }

  protected select(index: number): void {
    if (this.dragActive() || this.dragSettleAction()) {
      return;
    }

    if (index === this.currentIndex()) {
      return;
    }

    this.navigateTo(index, index > this.currentIndex() ? 'next' : 'previous');
  }

  protected toggleChrome(): void {
    this.chromeVisible.update((visible) => !visible);
  }

  protected isPortraitPhoto(photo: MemoryPhoto | null | undefined): boolean {
    return Boolean(photo?.width && photo?.height && photo.height > photo.width);
  }

  protected isDragCurrentPhoto(photo: MemoryPhoto): boolean {
    const current = this.currentPhoto();
    const preview = this.dragPreviewPhoto();

    return Boolean(preview && current && photo.id === current.id);
  }

  protected isDragAdjacentPhoto(photo: MemoryPhoto): boolean {
    const preview = this.dragPreviewPhoto();

    return Boolean(preview && photo.id === preview.id);
  }

  protected onStageClick(): void {
    if (this.ignoreNextStageClick) {
      this.ignoreNextStageClick = false;
      return;
    }

    if (this.currentPhoto() && !this.isVideoMimeType(this.currentPhoto()!.mimeType)) {
      this.toggleChrome();
    }
  }

  protected onStagePointerDown(event: PointerEvent): void {
    if (event.pointerType === 'mouse' || this.dragSettleAction()) {
      return;
    }

    const currentPhoto = this.currentPhoto();
    const stage = event.currentTarget;
    const photoCount = this.memory()?.photos.length ?? 0;

    if (
      !(stage instanceof HTMLElement) ||
      photoCount <= 1 ||
      !currentPhoto
    ) {
      return;
    }

    this.clearDrag();
    this.ignoreNextStageClick = false;
    this.activePointerId = event.pointerId;
    this.dragStartX = event.clientX;
    this.dragViewportWidth = stage.clientWidth || window.innerWidth || 1;
    this.dragActive.set(true);
    stage.setPointerCapture(event.pointerId);
  }

  protected onStagePointerMove(event: PointerEvent): void {
    if (!this.dragActive() || event.pointerId !== this.activePointerId) {
      return;
    }

    const delta = this.clampDragOffset(event.clientX - this.dragStartX);
    const direction = delta < 0 ? 'next' : delta > 0 ? 'previous' : null;

    this.dragOffsetX.set(delta);
    this.dragDirection.set(direction);
    this.dragPreviewIndex.set(this.resolvePreviewIndex(direction));

    if (Math.abs(delta) > 6) {
      this.ignoreNextStageClick = true;
    }

    if (direction && event.cancelable) {
      event.preventDefault();
    }
  }

  protected onStagePointerUp(event: PointerEvent): void {
    if (event.pointerId !== this.activePointerId) {
      return;
    }

    this.releasePointerCapture(event);

    if (!this.dragActive()) {
      return;
    }

    const previewIndex = this.dragPreviewIndex();
    const shouldCommit =
      previewIndex !== null &&
      Math.abs(this.dragOffsetX()) >= this.dragViewportWidth * VIEWER_DRAG_COMMIT_RATIO;

    if (previewIndex === null || this.dragOffsetX() === 0) {
      this.clearDrag();
      return;
    }

    this.startDragSettle(shouldCommit ? 'commit' : 'cancel', previewIndex);
  }

  protected onStagePointerCancel(event: PointerEvent): void {
    if (event.pointerId !== this.activePointerId) {
      return;
    }

    this.releasePointerCapture(event);

    if (!this.dragActive() || this.dragPreviewIndex() === null || this.dragOffsetX() === 0) {
      this.clearDrag();
      return;
    }

    this.startDragSettle('cancel');
  }

  @HostListener('window:keydown', ['$event'])
  protected handleWindowKeydown(event: KeyboardEvent): void {
    if (event.defaultPrevented || event.altKey || event.ctrlKey || event.metaKey) {
      return;
    }

    switch (event.key) {
      case 'ArrowLeft':
        event.preventDefault();
        this.previous();
        break;
      case 'ArrowRight':
        event.preventDefault();
        this.next();
        break;
      case 'Escape':
      case 'Esc':
        event.preventDefault();
        void this.closeViewer();
        break;
      default:
        break;
    }
  }

  private navigateTo(index: number, direction: ViewerTransitionDirection): void {
    const memory = this.memory();
    const targetPhoto = memory?.photos[index] ?? null;

    if (!memory || !targetPhoto || index === this.currentIndex()) {
      return;
    }

    this.clearDrag();
    this.dragDirection.set(direction);
    this.dragPreviewIndex.set(index);
    this.dragOffsetX.set(0);
    this.startDragSettle('commit', index);
  }

  private async load(): Promise<void> {
    if (!this.memoryId) {
      await this.router.navigate(['/archive']);
      return;
    }

    try {
      const memory = await this.memoriesService.getMemoryById(this.memoryId);

      if (!memory) {
        await this.router.navigate(['/archive']);
        return;
      }

      this.memory.set(memory);

      const initialIndex = memory.photos.findIndex((photo) => photo.id === this.photoId);
      this.clearDrag();
      this.currentIndex.set(initialIndex >= 0 ? initialIndex : 0);
    } catch {
      this.toast.error(
        'No se pudo abrir el archivo',
        this.memoriesService.lastError() ?? 'Revisa la configuracion de Supabase.',
      );
      await this.router.navigate(['/archive']);
    } finally {
      this.loading.set(false);
    }
  }

  private async closeViewer(): Promise<void> {
    const memory = this.memory();

    if (memory) {
      await this.router.navigate(['/memories', memory.id], {
        queryParams: this.detailQueryParams ?? undefined,
      });
      return;
    }

    await this.router.navigate(['/archive']);
  }

  private clampDragOffset(delta: number): number {
    const width = this.dragViewportWidth || window.innerWidth || 1;
    return Math.max(-width, Math.min(width, delta));
  }

  private resolvePreviewIndex(direction: ViewerTransitionDirection | null): number | null {
    const memory = this.memory();
    const photoCount = memory?.photos.length ?? 0;

    if (!memory || photoCount <= 1 || !direction) {
      return null;
    }

    return direction === 'next'
      ? (this.currentIndex() + 1) % photoCount
      : (this.currentIndex() - 1 + photoCount) % photoCount;
  }

  private startDragSettle(
    action: ViewerDragSettleAction,
    previewIndex: number | null = this.dragPreviewIndex(),
  ): void {
    this.dragActive.set(false);
    this.dragSettleAction.set(action);
    this.dragCommitTargetIndex = action === 'commit' ? previewIndex : null;

    if (this.dragSettleTimeoutId !== null) {
      clearTimeout(this.dragSettleTimeoutId);
    }

    this.dragSettleTimeoutId = setTimeout(() => {
      if (this.dragSettleAction() === 'commit' && this.dragCommitTargetIndex !== null) {
        this.currentIndex.set(this.dragCommitTargetIndex);
      }

      this.clearDrag();
    }, VIEWER_MEDIA_TRANSITION_MS);
  }

  private releasePointerCapture(event: PointerEvent): void {
    const stage = event.currentTarget;

    if (!(stage instanceof HTMLElement)) {
      return;
    }

    if (this.activePointerId !== null && stage.hasPointerCapture(this.activePointerId)) {
      stage.releasePointerCapture(this.activePointerId);
    }
  }

  private clearDrag(): void {
    if (this.dragSettleTimeoutId !== null) {
      clearTimeout(this.dragSettleTimeoutId);
      this.dragSettleTimeoutId = null;
    }

    this.activePointerId = null;
    this.dragStartX = 0;
    this.dragViewportWidth = 0;
    this.dragCommitTargetIndex = null;
    this.dragActive.set(false);
    this.dragDirection.set(null);
    this.dragPreviewIndex.set(null);
    this.dragOffsetX.set(0);
    this.dragSettleAction.set(null);
  }
}
