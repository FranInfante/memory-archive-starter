import { Injectable } from '@angular/core';
import type { FFmpeg, ProgressEventCallback } from '@ffmpeg/ffmpeg';
import { MemoryDraftPhoto } from '../models/memory.models';
import { isImageMimeType, isVideoMimeType } from '../utils/media.utils';

const MAX_IMAGE_DIMENSION = 2200;
const IMAGE_QUALITY = 0.84;
const MAX_VIDEO_DIMENSION = 1280;
const TARGET_VIDEO_FRAME_RATE = 30;
const VIDEO_METADATA_TIMEOUT_MS = 8000;
const NATIVE_VIDEO_CONVERSION_TIMEOUT_MS = 1000 * 60 * 6;
const FFMPEG_LOAD_TIMEOUT_MS = 10000;
const VIDEO_QUALITY_CRF = '31';
const VIDEO_CPU_USED = '5';
const VIDEO_AUDIO_BITRATE = '96k';
const VIDEO_AUDIO_BITRATE_BPS = 96_000;
const VIDEO_CONVERSION_TIMEOUT_MS = 1000 * 60 * 4;
const FFMPEG_CORE_URL = '/ffmpeg/ffmpeg-core.js';
const FFMPEG_WASM_URL = '/ffmpeg/ffmpeg-core.wasm';
const FFMPEG_CLASS_WORKER_URL = '/ffmpeg/worker.js';

interface VideoMetadata {
  width: number | null;
  height: number | null;
  durationSeconds: number | null;
}

interface VideoDimensions {
  width: number;
  height: number;
}

export interface MediaProcessingStatus {
  label: string;
}

@Injectable({
  providedIn: 'root',
})
export class ImageProcessingService {
  private ffmpeg: FFmpeg | null = null;
  private ffmpegReadyPromise: Promise<FFmpeg> | null = null;

  async prepareMedia(
    files: File[],
    onStatusChange?: (status: MediaProcessingStatus) => void,
  ): Promise<MemoryDraftPhoto[]> {
    const prepared: MemoryDraftPhoto[] = [];

    for (const [index, file] of files.entries()) {
      const positionLabel = files.length > 1 ? ` (${index + 1}/${files.length})` : '';

      if (isImageMimeType(file.type)) {
        onStatusChange?.({ label: `Preparando foto${positionLabel}...` });
        prepared.push(await this.toDraftPhoto(file));
        continue;
      }

      if (isVideoMimeType(file.type)) {
        onStatusChange?.({ label: `Preparando video${positionLabel}...` });
        prepared.push(await this.toDraftVideo(file, onStatusChange, positionLabel));
        continue;
      }

      throw new Error(`"${file.name}" no es una foto ni un video compatible.`);
    }

    return prepared;
  }

  private async toDraftPhoto(file: File): Promise<MemoryDraftPhoto> {
    const image = await this.loadImage(file);
    const scale = Math.min(
      1,
      MAX_IMAGE_DIMENSION / Math.max(image.naturalWidth, image.naturalHeight),
    );
    const width = Math.max(1, Math.round(image.naturalWidth * scale));
    const height = Math.max(1, Math.round(image.naturalHeight * scale));
    const canvas = document.createElement('canvas');

    canvas.width = width;
    canvas.height = height;

    const context = canvas.getContext('2d');

    if (!context) {
      throw new Error('No se pudo inicializar el conversor de imagen.');
    }

    context.drawImage(image, 0, 0, width, height);

    const blob = await new Promise<Blob | null>((resolve) => {
      canvas.toBlob(resolve, 'image/webp', IMAGE_QUALITY);
    });

    if (!blob) {
      throw new Error(`No se pudo convertir "${file.name}" a WEBP.`);
    }

    const convertedFile = new File(
      [blob],
      `${file.name.replace(/\.[^.]+$/, '') || 'photo'}-${crypto.randomUUID().slice(0, 6)}.webp`,
      {
        type: 'image/webp',
        lastModified: Date.now(),
      },
    );

    return {
      draftId: crypto.randomUUID(),
      kind: 'new',
      previewUrl: URL.createObjectURL(convertedFile),
      file: convertedFile,
      fileName: convertedFile.name,
      mimeType: convertedFile.type,
      width,
      height,
      bytes: convertedFile.size,
    };
  }

  private async toDraftVideo(
    file: File,
    onStatusChange?: (status: MediaProcessingStatus) => void,
    positionLabel = '',
  ): Promise<MemoryDraftPhoto> {
    onStatusChange?.({ label: `Leyendo video${positionLabel}...` });
    const metadata = await this.loadVideoMetadata(file);
    const nativeRecorderMimeType = this.resolveRecorderMimeType();

    if (nativeRecorderMimeType && this.canUseNativeVideoConversion()) {
      onStatusChange?.({ label: `Convirtiendo video${positionLabel}... 0%` });
      const convertedFile = await this.convertVideoToWebmWithBrowser(
        file,
        metadata,
        nativeRecorderMimeType,
        onStatusChange,
        positionLabel,
      );
      onStatusChange?.({ label: `Finalizando video${positionLabel}...` });
      const convertedMetadata = await this.loadVideoMetadata(convertedFile);

      return this.createVideoDraft(convertedFile, convertedMetadata);
    }

    onStatusChange?.({ label: `Cargando motor de video${positionLabel}...` });
    const convertedFile = await this.convertVideoToWebmWithFfmpeg(
      file,
      metadata,
      onStatusChange,
      positionLabel,
    );
    onStatusChange?.({ label: `Finalizando video${positionLabel}...` });
    const convertedMetadata = await this.loadVideoMetadata(convertedFile);

    return this.createVideoDraft(convertedFile, convertedMetadata);
  }

  private async loadImage(file: File): Promise<HTMLImageElement> {
    const objectUrl = URL.createObjectURL(file);

    return new Promise<HTMLImageElement>((resolve, reject) => {
      const image = new Image();

      image.onload = () => {
        URL.revokeObjectURL(objectUrl);
        resolve(image);
      };

      image.onerror = () => {
        URL.revokeObjectURL(objectUrl);
        reject(new Error(`No se pudo leer "${file.name}".`));
      };

      image.src = objectUrl;
    });
  }

  private async loadVideoMetadata(file: File): Promise<VideoMetadata> {
    const objectUrl = URL.createObjectURL(file);

    return new Promise<VideoMetadata>((resolve, reject) => {
      const video = document.createElement('video');
      const timeoutId = window.setTimeout(() => {
        finalize({
          width: null,
          height: null,
          durationSeconds: null,
        });
      }, VIDEO_METADATA_TIMEOUT_MS);
      let settled = false;

      const finalize = (metadata: VideoMetadata) => {
        if (settled) {
          return;
        }

        settled = true;
        window.clearTimeout(timeoutId);
        cleanup();
        resolve(metadata);
      };

      const cleanup = () => {
        video.pause();
        video.removeAttribute('src');
        URL.revokeObjectURL(objectUrl);
      };

      video.preload = 'metadata';
      video.muted = true;
      video.playsInline = true;
      video.onloadedmetadata = () => {
        finalize({
          width: video.videoWidth,
          height: video.videoHeight,
          durationSeconds: Number.isFinite(video.duration) ? video.duration : null,
        });
      };
      video.onerror = () => {
        finalize({
          width: null,
          height: null,
          durationSeconds: null,
        });
      };
      video.src = objectUrl;
      video.load();
    });
  }

  private buildVideoScaleFilter(metadata: VideoMetadata): string {
    const dimensions = this.resolveVideoDimensions(metadata);
    return `scale=${dimensions.width}:${dimensions.height}`;
  }

  private createVideoDraft(file: File, metadata: VideoMetadata): MemoryDraftPhoto {
    return {
      draftId: crypto.randomUUID(),
      kind: 'new',
      previewUrl: URL.createObjectURL(file),
      file,
      fileName: file.name,
      mimeType: file.type,
      width: metadata.width,
      height: metadata.height,
      bytes: file.size,
    };
  }

  private resolveVideoBitrateKbps(metadata: VideoMetadata): number {
    const pixels = this.getVideoPixelCount(metadata);

    if (pixels >= 1920 * 1080) {
      return 1800;
    }

    if (pixels >= 1280 * 720) {
      return 1200;
    }

    if (pixels >= 854 * 480) {
      return 850;
    }

    return 600;
  }

  private resolveVideoMaxRateKbps(metadata: VideoMetadata): number {
    const pixels = this.getVideoPixelCount(metadata);

    if (pixels >= 1920 * 1080) {
      return 2400;
    }

    if (pixels >= 1280 * 720) {
      return 1600;
    }

    if (pixels >= 854 * 480) {
      return 1100;
    }

    return 800;
  }

  private resolveVideoBufferSizeKbps(metadata: VideoMetadata): number {
    const pixels = this.getVideoPixelCount(metadata);

    if (pixels >= 1920 * 1080) {
      return 3600;
    }

    if (pixels >= 1280 * 720) {
      return 2400;
    }

    if (pixels >= 854 * 480) {
      return 1600;
    }

    return 1200;
  }

  private getVideoPixelCount(metadata: VideoMetadata): number {
    const dimensions = this.resolveVideoDimensions(metadata);
    return dimensions.width * dimensions.height;
  }

  private resolveVideoDimensions(metadata: VideoMetadata): VideoDimensions {
    const sourceWidth = metadata.width ?? MAX_VIDEO_DIMENSION;
    const sourceHeight = metadata.height ?? MAX_VIDEO_DIMENSION;
    const largestSide = Math.max(sourceWidth, sourceHeight);
    const scale = Math.min(1, MAX_VIDEO_DIMENSION / largestSide);
    const scaledWidth = Math.max(2, Math.round(sourceWidth * scale));
    const scaledHeight = Math.max(2, Math.round(sourceHeight * scale));

    return {
      width: scaledWidth % 2 === 0 ? scaledWidth : scaledWidth - 1,
      height: scaledHeight % 2 === 0 ? scaledHeight : scaledHeight - 1,
    };
  }

  private resolveNativeVideoBitrate(file: File, metadata: VideoMetadata): number {
    const targetBitrate = this.resolveVideoBitrateKbps(metadata) * 1000;
    const maxBitrate = this.resolveVideoMaxRateKbps(metadata) * 1000;
    const originalBitrate = metadata.durationSeconds && metadata.durationSeconds > 0
      ? Math.round((file.size * 8) / metadata.durationSeconds)
      : null;

    if (!originalBitrate) {
      return targetBitrate;
    }

    const reducedBitrate = Math.round(originalBitrate * 0.72);
    const minimumAllowed = Math.min(originalBitrate, targetBitrate);

    return Math.max(minimumAllowed, Math.min(maxBitrate, reducedBitrate));
  }

  private resolveNativeConversionTimeout(metadata: VideoMetadata): number {
    const durationMs = Math.round((metadata.durationSeconds ?? 30) * 1000);
    return Math.max(NATIVE_VIDEO_CONVERSION_TIMEOUT_MS, durationMs + 45_000);
  }

  private resolveTargetFrameRate(): number {
    return TARGET_VIDEO_FRAME_RATE;
  }

  private sanitizeBaseName(fileName: string, fallback: string): string {
    const baseName = fileName.replace(/\.[^.]+$/, '').trim().toLowerCase();
    const sanitized = baseName.replace(/[^a-z0-9-_]+/g, '-').replace(/-{2,}/g, '-');

    return sanitized.replace(/^-|-$/g, '') || fallback;
  }

  private resolveRecorderMimeType(): string | null {
    if (typeof MediaRecorder === 'undefined') {
      return null;
    }

    const candidates = [
      'video/webm;codecs=vp8,opus',
      'video/webm;codecs=vp9,opus',
      'video/webm;codecs=vp8',
      'video/webm',
    ];

    return candidates.find((candidate) => MediaRecorder.isTypeSupported(candidate)) ?? null;
  }

  private canUseNativeVideoConversion(): boolean {
    if (
      typeof MediaRecorder === 'undefined'
      || typeof HTMLCanvasElement === 'undefined'
      || typeof HTMLVideoElement === 'undefined'
    ) {
      return false;
    }

    return Boolean(HTMLCanvasElement.prototype.captureStream);
  }

  private async convertVideoToWebmWithBrowser(
    file: File,
    metadata: VideoMetadata,
    recorderMimeType: string,
    onStatusChange?: (status: MediaProcessingStatus) => void,
    positionLabel = '',
  ): Promise<File> {
    const dimensions = this.resolveVideoDimensions(metadata);
    const objectUrl = URL.createObjectURL(file);
    const outputFileName = `${this.sanitizeBaseName(file.name, 'video')}-${crypto.randomUUID().slice(0, 6)}.webm`;

    return new Promise<File>((resolve, reject) => {
      const video = document.createElement('video');
      const canvas = document.createElement('canvas');
      const context = canvas.getContext('2d');

      if (!context) {
        URL.revokeObjectURL(objectUrl);
        reject(new Error('No se pudo inicializar el conversor de video del navegador.'));
        return;
      }

      canvas.width = dimensions.width;
      canvas.height = dimensions.height;
      context.imageSmoothingEnabled = true;
      context.imageSmoothingQuality = 'high';

      let settled = false;
      let recorder: MediaRecorder | null = null;
      let canvasStream: MediaStream | null = null;
      let outputStream: MediaStream | null = null;
      let audioContext: AudioContext | null = null;
      let audioDestination: MediaStreamAudioDestinationNode | null = null;
      let animationFrameId: number | null = null;
      let videoFrameCallbackId: number | null = null;
      let conversionStarted = false;
      const chunks: Blob[] = [];
      const conversionTimeoutId = window.setTimeout(() => {
        fail(
          new Error(
            `No se pudo terminar la conversion de "${file.name}". Prueba con un video mas corto.`,
          ),
        );
      }, this.resolveNativeConversionTimeout(metadata));

      const cleanup = () => {
        window.clearTimeout(conversionTimeoutId);

        if (animationFrameId !== null) {
          window.cancelAnimationFrame(animationFrameId);
          animationFrameId = null;
        }

        if (videoFrameCallbackId !== null && typeof video.cancelVideoFrameCallback === 'function') {
          video.cancelVideoFrameCallback(videoFrameCallbackId);
          videoFrameCallbackId = null;
        }

        if (recorder && recorder.state !== 'inactive') {
          try {
            recorder.stop();
          } catch {
            // MediaRecorder may already be tearing down.
          }
        }

        for (const stream of [outputStream, canvasStream, audioDestination?.stream ?? null]) {
          stream?.getTracks().forEach((track) => track.stop());
        }

        void audioContext?.close();
        video.pause();
        video.removeAttribute('src');
        video.load();
        URL.revokeObjectURL(objectUrl);
      };

      const finish = (blob: Blob) => {
        if (settled) {
          return;
        }

        settled = true;
        cleanup();
        resolve(new File([blob], outputFileName, { type: 'video/webm', lastModified: Date.now() }));
      };

      const fail = (error: unknown) => {
        if (settled) {
          return;
        }

        settled = true;
        cleanup();
        reject(
          error instanceof Error
            ? error
            : new Error(`No se pudo convertir "${file.name}" a WEBM.`),
        );
      };

      const drawCurrentFrame = () => {
        context.drawImage(video, 0, 0, dimensions.width, dimensions.height);

        const durationSeconds =
          metadata.durationSeconds && metadata.durationSeconds > 0
            ? metadata.durationSeconds
            : Number.isFinite(video.duration) && video.duration > 0
              ? video.duration
              : null;

        if (!durationSeconds) {
          return;
        }

        const percentage = Math.max(
          0,
          Math.min(99, Math.round((video.currentTime / durationSeconds) * 100)),
        );
        onStatusChange?.({ label: `Convirtiendo video${positionLabel}... ${percentage}%` });
      };

      const scheduleNextFrame = () => {
        if (settled || video.ended || video.paused) {
          return;
        }

        if (typeof video.requestVideoFrameCallback === 'function') {
          videoFrameCallbackId = video.requestVideoFrameCallback(() => {
            drawCurrentFrame();
            scheduleNextFrame();
          });
          return;
        }

        animationFrameId = window.requestAnimationFrame(() => {
          drawCurrentFrame();
          scheduleNextFrame();
        });
      };

      const handleRecorderStop = () => {
        if (settled) {
          return;
        }

        const outputBlob = new Blob(chunks, { type: 'video/webm' });

        if (outputBlob.size === 0) {
          fail(new Error(`No se pudo generar un WEBM valido para "${file.name}".`));
          return;
        }

        finish(outputBlob);
      };

      const handleVideoEnded = () => {
        drawCurrentFrame();
        onStatusChange?.({ label: `Finalizando video${positionLabel}...` });

        if (recorder?.state === 'recording') {
          recorder.stop();
          return;
        }

        fail(new Error(`No se pudo terminar la conversion de "${file.name}" a WEBM.`));
      };

      const startConversion = async () => {
        if (conversionStarted) {
          return;
        }

        conversionStarted = true;

        try {
          drawCurrentFrame();
          canvasStream = canvas.captureStream(this.resolveTargetFrameRate());
          const audioTracks: MediaStreamTrack[] = [];

          if (typeof AudioContext !== 'undefined') {
            try {
              audioContext = new AudioContext();
              const audioSource = audioContext.createMediaElementSource(video);
              audioDestination = audioContext.createMediaStreamDestination();
              audioSource.connect(audioDestination);

              if (audioContext.state === 'suspended') {
                await audioContext.resume();
              }

              audioTracks.push(...audioDestination.stream.getAudioTracks());
            } catch {
              void audioContext?.close();
              audioContext = null;
              audioDestination = null;
            }
          }

          outputStream = new MediaStream([
            ...canvasStream.getVideoTracks(),
            ...audioTracks,
          ]);

          recorder = new MediaRecorder(outputStream, {
            mimeType: recorderMimeType,
            videoBitsPerSecond: this.resolveNativeVideoBitrate(file, metadata),
            audioBitsPerSecond: VIDEO_AUDIO_BITRATE_BPS,
          });
          recorder.ondataavailable = (event) => {
            if (event.data.size > 0) {
              chunks.push(event.data);
            }
          };
          recorder.onerror = () => {
            fail(new Error(`No se pudo convertir "${file.name}" a WEBM.`));
          };
          recorder.onstop = handleRecorderStop;
          video.onended = handleVideoEnded;
          await video.play();
          recorder.start(1_000);
          scheduleNextFrame();
        } catch (error) {
          fail(error);
        }
      };

      video.preload = 'auto';
      video.playsInline = true;
      video.muted = true;
      video.onloadeddata = () => {
        void startConversion();
      };
      video.ontimeupdate = () => {
        drawCurrentFrame();
      };
      video.onerror = () => {
        fail(new Error(`No se pudo leer "${file.name}" para convertirlo a WEBM.`));
      };
      video.src = objectUrl;
      video.load();
    });
  }

  private async convertVideoToWebmWithFfmpeg(
    file: File,
    metadata: VideoMetadata,
    onStatusChange?: (status: MediaProcessingStatus) => void,
    positionLabel = '',
  ): Promise<File> {
    const ffmpeg = await this.getFfmpegWithTimeout();
    const { fetchFile } = await import('@ffmpeg/util');
    const sourceExtension = file.name.includes('.')
      ? file.name.split('.').pop()?.toLowerCase() ?? 'mp4'
      : 'mp4';
    const inputFileName = `${crypto.randomUUID()}.${sourceExtension}`;
    const outputFileName = `${this.sanitizeBaseName(file.name, 'video')}-${crypto.randomUUID().slice(0, 6)}.webm`;
    const progressHandler: ProgressEventCallback = ({ progress }) => {
      const percentage = Math.max(0, Math.min(100, Math.round(progress * 100)));
      onStatusChange?.({ label: `Convirtiendo video${positionLabel}... ${percentage}%` });
    };

    ffmpeg.on('progress', progressHandler);
    await ffmpeg.writeFile(inputFileName, await fetchFile(file));

    try {
      onStatusChange?.({ label: `Convirtiendo video${positionLabel}... 0%` });
      const exitCode = await ffmpeg.exec([
        '-i',
        inputFileName,
        '-map',
        '0:v:0',
        '-map',
        '0:a?',
        '-vf',
        this.buildVideoScaleFilter(metadata),
        '-c:v',
        'libvpx',
        '-crf',
        VIDEO_QUALITY_CRF,
        '-b:v',
        `${this.resolveVideoBitrateKbps(metadata)}k`,
        '-maxrate',
        `${this.resolveVideoMaxRateKbps(metadata)}k`,
        '-bufsize',
        `${this.resolveVideoBufferSizeKbps(metadata)}k`,
        '-deadline',
        'realtime',
        '-cpu-used',
        VIDEO_CPU_USED,
        '-c:a',
        'libopus',
        '-b:a',
        VIDEO_AUDIO_BITRATE,
        '-pix_fmt',
        'yuv420p',
        outputFileName,
      ], VIDEO_CONVERSION_TIMEOUT_MS);

      if (exitCode !== 0) {
        throw new Error(
          `No se pudo convertir "${file.name}" a WEBM. Prueba con un video mas corto o de menor resolucion.`,
        );
      }

      const outputData = await ffmpeg.readFile(outputFileName);

      if (!(outputData instanceof Uint8Array)) {
        throw new Error(`No se pudo leer el video convertido de "${file.name}".`);
      }

      const convertedBytes = new Uint8Array(outputData);
      return new File([convertedBytes], outputFileName, {
        type: 'video/webm',
        lastModified: Date.now(),
      });
    } finally {
      ffmpeg.off('progress', progressHandler);
      await Promise.allSettled([
        ffmpeg.deleteFile(inputFileName),
        ffmpeg.deleteFile(outputFileName),
      ]);
    }
  }

  private async getFfmpeg(): Promise<FFmpeg> {
    if (this.ffmpeg) {
      return this.ffmpeg;
    }

    if (!this.ffmpegReadyPromise) {
      this.ffmpegReadyPromise = this.loadFfmpeg().catch((error) => {
        this.ffmpegReadyPromise = null;
        throw error;
      });
    }

    return this.ffmpegReadyPromise;
  }

  private async getFfmpegWithTimeout(): Promise<FFmpeg> {
    const ffmpeg = await Promise.race([
      this.getFfmpeg(),
      new Promise<never>((_, reject) => {
        window.setTimeout(() => {
          reject(
            new Error(
              'No se pudo cargar el motor de compresion de video. Recarga la pagina e intentalo otra vez.',
            ),
          );
        }, FFMPEG_LOAD_TIMEOUT_MS);
      }),
    ]);

    return ffmpeg;
  }

  private async loadFfmpeg(): Promise<FFmpeg> {
    const { FFmpeg } = await import('@ffmpeg/ffmpeg');
    const ffmpeg = new FFmpeg();

    await ffmpeg.load({
      classWorkerURL: FFMPEG_CLASS_WORKER_URL,
      coreURL: FFMPEG_CORE_URL,
      wasmURL: FFMPEG_WASM_URL,
    });

    this.ffmpeg = ffmpeg;
    return ffmpeg;
  }
}
