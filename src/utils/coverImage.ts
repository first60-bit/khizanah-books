export interface PreparedCoverScan {
  thumbDataUrl: string;
  scanBase64: string;
  mimeType: 'image/jpeg';
  ocrDataUrl: string;
}

function loadImageFromFile(file: File): Promise<HTMLImageElement> {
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

function drawScaledJpeg(
  img: HTMLImageElement,
  maxW: number,
  maxH: number,
  quality: number
): string {
  const ratio = Math.min(maxW / img.width, maxH / img.height, 1);
  const w = Math.max(1, Math.round(img.width * ratio));
  const h = Math.max(1, Math.round(img.height * ratio));

  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('تعذّر معالجة الصورة');
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, w, h);
  ctx.drawImage(img, 0, 0, w, h);
  return canvas.toDataURL('image/jpeg', quality);
}

function drawContrastGrayscaleForOcr(img: HTMLImageElement): string {
  const maxDim = 1200;
  const ratio = Math.min(maxDim / Math.max(img.width, img.height), 1);
  const w = Math.max(1, Math.round(img.width * ratio));
  const h = Math.max(1, Math.round(img.height * ratio));

  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('تعذّر معالجة الصورة للقراءة');

  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, w, h);
  ctx.drawImage(img, 0, 0, w, h);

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

export async function prepareCoverForScan(file: File): Promise<PreparedCoverScan> {
  const img = await loadImageFromFile(file);

  // Thumbnail saved to library (< 90 KB)
  let thumbQuality = 0.72;
  let thumbDataUrl = drawScaledJpeg(img, 220, 330, thumbQuality);
  while (thumbDataUrl.length > 90000 && thumbQuality > 0.35) {
    thumbQuality -= 0.1;
    thumbDataUrl = drawScaledJpeg(img, 220, 330, thumbQuality);
  }

  // Higher-resolution JPEG for AI cover vision (sharp gold calligraphy on dark hardcovers)
  let scanDataUrl = drawScaledJpeg(img, 1280, 1280, 0.88);
  if (scanDataUrl.length > 1_800_000) {
    scanDataUrl = drawScaledJpeg(img, 1024, 1024, 0.78);
  }
  const scanBase64 = scanDataUrl.replace(/^data:image\/jpeg;base64,/, '');

  // Enhanced grayscale image for Arabic + English OCR
  const ocrDataUrl = drawContrastGrayscaleForOcr(img);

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
