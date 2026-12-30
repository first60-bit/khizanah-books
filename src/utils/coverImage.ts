export interface PreparedCoverScan {
  thumbDataUrl: string;
  scanBase64: string;
  mimeType: 'image/jpeg';
  ocrDataUrl: string;
}

export interface CropRect {
  x: number;
  y: number;
  width: number;
  height: number;
}

type ImageSource = HTMLImageElement | HTMLCanvasElement;

export function loadImageFromFile(file: File): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('تعذّر قراءة ملف الصورة'));
    reader.onload = () => {
      const img = new Image();
      img.onload = () => resolve(img);
      img.onerror = () => reject(new Error('تعذّر تحميل الصورة'));
      img.src = String(reader.result || '');
    };
    reader.readAsDataURL(file);
  });
}

export function renderCroppedRotatedCanvas(
  img: HTMLImageElement,
  crop: CropRect,
  rotationDeg: 0 | 90 | 180 | 270
): HTMLCanvasElement {
  const rad = (rotationDeg * Math.PI) / 180;
  const swap = rotationDeg === 90 || rotationDeg === 270;
  const rotW = swap ? img.height : img.width;
  const rotH = swap ? img.width : img.height;

  const rotated = document.createElement('canvas');
  rotated.width = Math.max(1, rotW);
  rotated.height = Math.max(1, rotH);
  const rctx = rotated.getContext('2d');
  if (!rctx) throw new Error('تعذّر تدوير الصورة');

  rctx.fillStyle = '#ffffff';
  rctx.fillRect(0, 0, rotated.width, rotated.height);
  rctx.save();
  rctx.translate(rotated.width / 2, rotated.height / 2);
  rctx.rotate(rad);
  rctx.drawImage(img, -img.width / 2, -img.height / 2);
  rctx.restore();

  const sx = Math.max(0, Math.min(rotated.width - 1, Math.round(crop.x * rotated.width)));
  const sy = Math.max(0, Math.min(rotated.height - 1, Math.round(crop.y * rotated.height)));
  const sw = Math.max(1, Math.min(rotated.width - sx, Math.round(crop.width * rotated.width)));
  const sh = Math.max(1, Math.min(rotated.height - sy, Math.round(crop.height * rotated.height)));

  const out = document.createElement('canvas');
  out.width = sw;
  out.height = sh;
  const octx = out.getContext('2d');
  if (!octx) throw new Error('تعذّر قصّ الصورة');
  octx.fillStyle = '#ffffff';
  octx.fillRect(0, 0, sw, sh);
  octx.drawImage(rotated, sx, sy, sw, sh, 0, 0, sw, sh);
  return out;
}

function drawScaledJpeg(
  src: ImageSource,
  maxW: number,
  maxH: number,
  quality: number
): string {
  const ratio = Math.min(maxW / src.width, maxH / src.height, 1);
  const w = Math.max(1, Math.round(src.width * ratio));
  const h = Math.max(1, Math.round(src.height * ratio));

  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('تعذّر معالجة الصورة');
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, w, h);
  ctx.drawImage(src, 0, 0, w, h);
  return canvas.toDataURL('image/jpeg', quality);
}

function drawContrastGrayscaleForOcr(src: ImageSource): string {
  const maxDim = 1280;
  const ratio = Math.min(maxDim / Math.max(src.width, src.height), 1);
  const w = Math.max(1, Math.round(src.width * ratio));
  const h = Math.max(1, Math.round(src.height * ratio));

  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('تعذّر معالجة الصورة للقراءة');

  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, w, h);
  ctx.drawImage(src, 0, 0, w, h);

  try {
    const imgData = ctx.getImageData(0, 0, w, h);
    const data = imgData.data;
    // Boost contrast slightly while keeping Arabic strokes clean
    const contrast = 1.28;
    for (let i = 0; i < data.length; i += 4) {
      const gray = 0.299 * data[i] + 0.587 * data[i + 1] + 0.114 * data[i + 2];
      const adjusted = Math.max(0, Math.min(255, (gray - 128) * contrast + 128));
      data[i] = adjusted;
      data[i + 1] = adjusted;
      data[i + 2] = adjusted;
    }
    ctx.putImageData(imgData, 0, 0);
  } catch {
    // Fallback to raw drawn image if canvas pixel manipulation fails
  }

  return canvas.toDataURL('image/jpeg', 0.9);
}

export async function compressCoverImage(file: File): Promise<string> {
  const img = await loadImageFromFile(file);
  let quality = 0.72;
  let output = drawScaledJpeg(img, 220, 330, quality);
  while (output.length > 90000 && quality > 0.35) {
    quality -= 0.1;
    output = drawScaledJpeg(img, 220, 330, quality);
  }
  if (output.length > 110000) {
    throw new Error('حجم الصورة كبير جداً، جرّب صورة أخرى');
  }
  return output;
}

export async function prepareCoverForScan(
  input: File | HTMLCanvasElement
): Promise<PreparedCoverScan> {
  const src: ImageSource =
    input instanceof HTMLCanvasElement ? input : await loadImageFromFile(input);

  // Thumbnail saved to library (< 90 KB)
  let thumbQuality = 0.72;
  let thumbDataUrl = drawScaledJpeg(src, 220, 330, thumbQuality);
  while (thumbDataUrl.length > 90000 && thumbQuality > 0.35) {
    thumbQuality -= 0.1;
    thumbDataUrl = drawScaledJpeg(src, 220, 330, thumbQuality);
  }

  // Higher-resolution JPEG for AI cover vision (sharp gold calligraphy on dark hardcovers)
  let scanDataUrl = drawScaledJpeg(src, 1280, 1280, 0.88);
  if (scanDataUrl.length > 1_800_000) {
    scanDataUrl = drawScaledJpeg(src, 1024, 1024, 0.78);
  }
  const scanBase64 = scanDataUrl.replace(/^data:image\/jpeg;base64,/, '');

  // Enhanced grayscale image for Arabic + English OCR
  const ocrDataUrl = drawContrastGrayscaleForOcr(src);

  return {
    thumbDataUrl,
    scanBase64,
    mimeType: 'image/jpeg',
    ocrDataUrl,
  };
}

export function pickCoverColor(title: string, fallback = '#1E4D3B'): string {
  const palette = [
    '#1E4D3B', '#6E3A2E', '#23435E', '#7A5424', '#3C4A3E',
    '#5A3945', '#314B4C', '#6A4B35', '#2C3E50', '#4E5B31',
  ];
  if (!title) return fallback;
  let hash = 0;
  for (let i = 0; i < title.length; i += 1) {
    hash = (hash * 31 + title.charCodeAt(i)) % 997;
  }
  return palette[Math.abs(hash) % palette.length];
}
