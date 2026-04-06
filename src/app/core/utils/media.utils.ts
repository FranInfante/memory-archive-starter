export const isImageMimeType = (mimeType: string | null | undefined): boolean =>
  Boolean(mimeType?.startsWith('image/'));

export const isVideoMimeType = (mimeType: string | null | undefined): boolean =>
  Boolean(mimeType?.startsWith('video/'));

export const getFileExtensionFromMimeType = (mimeType: string): string => {
  if (mimeType === 'image/webp') {
    return 'webp';
  }

  if (mimeType === 'video/webm') {
    return 'webm';
  }

  return mimeType.split('/')[1] ?? 'bin';
};
