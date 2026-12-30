import React, { useMemo, useRef, useState } from 'react';
import { Check, Crop, Maximize2, RotateCcw, RotateCw, X } from 'lucide-react';
import { renderCroppedRotatedCanvas, type CropRect } from '../utils/coverImage';

interface CoverCropperProps {
  image: HTMLImageElement;
  confirmLabel?: string;
  onConfirm: (canvas: HTMLCanvasElement) => void;
  onCancel: () => void;
}

type DragMode = 'move' | 'nw' | 'ne' | 'sw' | 'se' | null;

const DEFAULT_CROP: CropRect = { x: 0.06, y: 0.04, width: 0.88, height: 0.92 };
const FULL_CROP: CropRect = { x: 0, y: 0, width: 1, height: 1 };
const MIN_SIZE = 0.18;

function clamp(n: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, n));
}

export const CoverCropper: React.FC<CoverCropperProps> = ({
  image,
  confirmLabel = 'قصّ وقراءة على الجهاز',
  onConfirm,
  onCancel,
}) => {
  const [rotation, setRotation] = useState<0 | 90 | 180 | 270>(0);
  const [crop, setCrop] = useState<CropRect>(DEFAULT_CROP);
  const stageRef = useRef<HTMLDivElement | null>(null);
  const dragRef = useRef<{
    mode: DragMode;
    startX: number;
    startY: number;
    startCrop: CropRect;
  } | null>(null);

  const previewDataUrl = useMemo(() => {
    const canvas = renderCroppedRotatedCanvas(image, FULL_CROP, rotation);
    return canvas.toDataURL('image/jpeg', 0.85);
  }, [image, rotation]);

  const rotateBy = (delta: 90 | -90) => {
    setRotation((prev) => (((prev + delta) + 360) % 360) as 0 | 90 | 180 | 270);
    setCrop(DEFAULT_CROP);
  };

  const beginDrag = (e: React.PointerEvent, mode: DragMode) => {
    e.preventDefault();
    e.stopPropagation();
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
    dragRef.current = {
      mode,
      startX: e.clientX,
      startY: e.clientY,
      startCrop: { ...crop },
    };
  };

  const handlePointerMove = (e: React.PointerEvent) => {
    const drag = dragRef.current;
    const stage = stageRef.current;
    if (!drag || !stage || !drag.mode) return;

    const rect = stage.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return;

    const dx = (e.clientX - drag.startX) / rect.width;
    const dy = (e.clientY - drag.startY) / rect.height;
    const s = drag.startCrop;

    if (drag.mode === 'move') {
      setCrop({
        x: clamp(s.x + dx, 0, 1 - s.width),
        y: clamp(s.y + dy, 0, 1 - s.height),
        width: s.width,
        height: s.height,
      });
      return;
    }

    let left = s.x;
    let top = s.y;
    let right = s.x + s.width;
    let bottom = s.y + s.height;

    if (drag.mode === 'nw' || drag.mode === 'sw') {
      left = clamp(s.x + dx, 0, right - MIN_SIZE);
    }
    if (drag.mode === 'ne' || drag.mode === 'se') {
      right = clamp(s.x + s.width + dx, left + MIN_SIZE, 1);
    }
    if (drag.mode === 'nw' || drag.mode === 'ne') {
      top = clamp(s.y + dy, 0, bottom - MIN_SIZE);
    }
    if (drag.mode === 'sw' || drag.mode === 'se') {
      bottom = clamp(s.y + s.height + dy, top + MIN_SIZE, 1);
    }

    setCrop({
      x: left,
      y: top,
      width: right - left,
      height: bottom - top,
    });
  };

  const endDrag = () => {
    dragRef.current = null;
  };

  const handleConfirm = (rect: CropRect) => {
    const cropped = renderCroppedRotatedCanvas(image, rect, rotation);
    onConfirm(cropped);
  };

  return (
    <div className="cropper-card" id="cover-cropper-panel">
      <div className="cropper-header">
        <div className="cover-scan-title">
          <Crop size={16} />
          <span>قصّ وتدوير الغلاف على جهازك قبل القراءة</span>
        </div>
        <button
          type="button"
          className="icon-btn"
          onClick={onCancel}
          aria-label="إلغاء القصّ"
        >
          <X size={16} />
        </button>
      </div>

      <p className="cover-scan-desc" style={{ marginBottom: 10 }}>
        اسحب الإطار أو زواياه ليُحيط بالغلاف فقط — هذا يرفع دقة القراءة المحلية ويحفظ صورتك على جهازك دون إرسالها.
      </p>

      <div className="cropper-stage-wrap">
        <div
          ref={stageRef}
          className="cropper-stage"
          dir="ltr"
          onPointerMove={handlePointerMove}
          onPointerUp={endDrag}
          onPointerCancel={endDrag}
        >
          <img
            src={previewDataUrl}
            alt="معاينة قصّ الغلاف"
            draggable={false}
            className="cropper-img"
          />
          <div
            className="cropper-box"
            style={{
              left: `${crop.x * 100}%`,
              top: `${crop.y * 100}%`,
              width: `${crop.width * 100}%`,
              height: `${crop.height * 100}%`,
            }}
            onPointerDown={(e) => beginDrag(e, 'move')}
          >
            <div
              className="cropper-handle nw"
              onPointerDown={(e) => beginDrag(e, 'nw')}
              aria-label="تعديل الزاوية العلوية اليسرى"
            />
            <div
              className="cropper-handle ne"
              onPointerDown={(e) => beginDrag(e, 'ne')}
              aria-label="تعديل الزاوية العلوية اليمنى"
            />
            <div
              className="cropper-handle sw"
              onPointerDown={(e) => beginDrag(e, 'sw')}
              aria-label="تعديل الزاوية السفلية اليسرى"
            />
            <div
              className="cropper-handle se"
              onPointerDown={(e) => beginDrag(e, 'se')}
              aria-label="تعديل الزاوية السفلية اليمنى"
            />
          </div>
        </div>
      </div>

      <div className="cropper-toolbar">
        <button
          type="button"
          className="btn btn-secondary btn-sm"
          onClick={() => rotateBy(-90)}
        >
          <RotateCcw size={14} />
          <span>يسار 90°</span>
        </button>
        <button
          type="button"
          className="btn btn-secondary btn-sm"
          onClick={() => rotateBy(90)}
        >
          <RotateCw size={14} />
          <span>يمين 90°</span>
        </button>
        <button
          type="button"
          className="btn btn-ghost btn-sm"
          onClick={() => setCrop(FULL_CROP)}
        >
          <Maximize2 size={14} />
          <span>تحديد كامل</span>
        </button>
      </div>

      <div className="cropper-actions">
        <button
          type="button"
          id="crop-confirm-btn"
          className="btn btn-primary"
          onClick={() => handleConfirm(crop)}
        >
          <Check size={16} />
          <span>{confirmLabel}</span>
        </button>
        <button
          type="button"
          id="crop-skip-btn"
          className="btn btn-secondary"
          onClick={() => handleConfirm(FULL_CROP)}
        >
          <span>تخطي القصّ</span>
        </button>
      </div>
    </div>
  );
};
