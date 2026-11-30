// Turning a poster (DTGym SVG or a gym's uploaded image) into a file people can save or share.
export interface PosterImage {
  readonly url: string; // object URL, revoked by the owner
  readonly blob: Blob;
  readonly fromUpload: boolean;
}

export const posterFileName = (name: string, ext: string) =>
  `${name.trim().toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'exercise'}-dtgym-poster.${ext}`;

const EXT: Record<string, string> = { 'image/png': 'png', 'image/jpeg': 'jpg', 'image/webp': 'webp' };

/** A PNG of the poster. Uploaded PNG/JPEG/WebP images are passed through as they are. */
export async function posterFile(poster: PosterImage, name: string): Promise<File> {
  if (poster.fromUpload) return new File([poster.blob], posterFileName(name, EXT[poster.blob.type] ?? 'png'), { type: poster.blob.type });
  const img = new Image();
  img.decoding = 'async';
  img.src = poster.url;
  await img.decode();
  const canvas = document.createElement('canvas');
  canvas.width = img.naturalWidth || 1080;
  canvas.height = img.naturalHeight || 1920;
  const g = canvas.getContext('2d');
  if (!g) throw new Error('This browser cannot make an image file.');
  g.drawImage(img, 0, 0, canvas.width, canvas.height);
  const png = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/png'));
  if (!png) throw new Error('Could not make the image file.');
  return new File([png], posterFileName(name, 'png'), { type: 'image/png' });
}

export function downloadFile(file: File): void {
  const url = URL.createObjectURL(file);
  const a = document.createElement('a');
  a.href = url;
  a.download = file.name;
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export const canShareFiles = (file: File): boolean =>
  typeof navigator !== 'undefined' && typeof navigator.share === 'function' && (navigator.canShare?.({ files: [file] }) ?? false);
