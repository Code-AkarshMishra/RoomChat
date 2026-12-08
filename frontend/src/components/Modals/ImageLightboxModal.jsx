import React, { useEffect, useRef, useState } from 'react';
import { Crop, Download, RotateCcw, X } from 'lucide-react';

const clamp = (value, min, max) => Math.min(Math.max(value, min), max);

export default function ImageLightboxModal({
  imageUrl,
  onClose,
  allowDownload = true,
  allowCrop = true,
}) {
  const imageRef = useRef(null);
  const dragStartRef = useRef(null);
  const [isCropping, setIsCropping] = useState(false);
  const [cropRect, setCropRect] = useState(null);
  const [croppedImage, setCroppedImage] = useState('');
  const [cropError, setCropError] = useState('');

  useEffect(() => {
    setIsCropping(false);
    setCropRect(null);
    setCroppedImage('');
    setCropError('');
  }, [imageUrl]);

  const getImagePoint = (event) => {
    const bounds = imageRef.current?.getBoundingClientRect();
    if (!bounds) return null;
    return {
      x: clamp(event.clientX - bounds.left, 0, bounds.width),
      y: clamp(event.clientY - bounds.top, 0, bounds.height),
      width: bounds.width,
      height: bounds.height,
    };
  };

  const beginSelection = (event) => {
    if (!isCropping || event.button !== 0) return;
    event.preventDefault();
    const point = getImagePoint(event);
    if (!point) return;
    dragStartRef.current = point;
    setCropRect({ x: point.x, y: point.y, width: 0, height: 0 });
    setCropError('');
    event.currentTarget.setPointerCapture(event.pointerId);
  };

  const updateSelection = (event) => {
    if (!dragStartRef.current) return;
    const point = getImagePoint(event);
    if (!point) return;
    const start = dragStartRef.current;
    setCropRect({
      x: Math.min(start.x, point.x),
      y: Math.min(start.y, point.y),
      width: Math.abs(point.x - start.x),
      height: Math.abs(point.y - start.y),
    });
  };

  const finishSelection = (event) => {
    updateSelection(event);
    dragStartRef.current = null;
  };

  const createCrop = () => {
    const image = imageRef.current;
    if (!image || !cropRect || cropRect.width < 8 || cropRect.height < 8) {
      setCropError('Drag over the image to select the area you want to crop.');
      return;
    }

    try {
      const scaleX = image.naturalWidth / image.clientWidth;
      const scaleY = image.naturalHeight / image.clientHeight;
      const canvas = document.createElement('canvas');
      canvas.width = Math.round(cropRect.width * scaleX);
      canvas.height = Math.round(cropRect.height * scaleY);
      const context = canvas.getContext('2d');
      if (!context) throw new Error('Image cropping is not supported by this browser.');

      context.drawImage(
        image,
        Math.round(cropRect.x * scaleX),
        Math.round(cropRect.y * scaleY),
        canvas.width,
        canvas.height,
        0,
        0,
        canvas.width,
        canvas.height
      );
      setCroppedImage(canvas.toDataURL('image/png'));
      setIsCropping(false);
      setCropError('');
    } catch (error) {
      console.error('Could not crop image:', error);
      setCropError('Could not crop this image. Try saving it and cropping it in your gallery.');
    }
  };

  const resetCrop = () => {
    setIsCropping(true);
    setCroppedImage('');
    setCropRect(null);
    setCropError('');
  };

  const downloadImage = (url, filename) => {
    const anchor = document.createElement('a');
    anchor.href = url;
    anchor.download = filename;
    anchor.rel = 'noopener';
    document.body.appendChild(anchor);
    anchor.click();
    anchor.remove();
  };

  if (!imageUrl) return null;

  return (
    <div
      onClick={onClose}
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/95 p-3 backdrop-blur-md sm:p-4"
    >
      <div
        onClick={(event) => event.stopPropagation()}
        className="relative flex max-h-[95dvh] max-w-5xl flex-col items-center"
      >
        <button
          type="button"
          onClick={onClose}
          className="absolute -top-11 right-0 z-10 rounded-full p-2 text-slate-300 transition-colors hover:bg-slate-800 hover:text-white"
          aria-label="Close image"
        >
          <X className="h-6 w-6" />
        </button>

        <div className="relative flex min-h-0 max-h-[76dvh] max-w-full items-center justify-center">
          {croppedImage ? (
            <img
              src={croppedImage}
              alt="Cropped image preview"
              className="max-h-[76dvh] max-w-full rounded-xl object-contain shadow-2xl"
            />
          ) : (
            <div className="relative inline-flex max-h-[76dvh] max-w-full">
              <img
                ref={imageRef}
                src={imageUrl}
                alt="Enlarged shared media"
                crossOrigin={imageUrl.startsWith('blob:') || imageUrl.startsWith('data:') ? undefined : 'anonymous'}
                draggable={allowDownload && !isCropping}
                onContextMenu={allowDownload ? undefined : (event) => event.preventDefault()}
                onPointerDown={beginSelection}
                onPointerMove={updateSelection}
                onPointerUp={finishSelection}
                className={`max-h-[76dvh] max-w-full rounded-xl object-contain shadow-2xl ${
                  isCropping ? 'cursor-crosshair touch-none select-none' : ''
                }`}
              />
              {isCropping && cropRect && (
                <div
                  aria-hidden="true"
                  className="pointer-events-none absolute border-2 border-white bg-white/10 shadow-[0_0_0_9999px_rgba(0,0,0,0.55)]"
                  style={{
                    left: cropRect.x,
                    top: cropRect.y,
                    width: cropRect.width,
                    height: cropRect.height,
                  }}
                />
              )}
            </div>
          )}
        </div>

        {cropError && <p role="alert" className="mt-2 text-center text-sm text-rose-300">{cropError}</p>}

        <div className="mt-3 flex max-w-full flex-wrap items-center justify-center gap-2">
          {allowCrop && !croppedImage && (
            isCropping ? (
              <>
                <button
                  type="button"
                  onClick={() => { setIsCropping(false); setCropRect(null); setCropError(''); }}
                  className="rounded-xl bg-slate-800 px-4 py-2.5 text-sm font-semibold text-slate-100 hover:bg-slate-700"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  onClick={createCrop}
                  className="rounded-xl bg-violet-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-violet-500"
                >
                  Crop selection
                </button>
              </>
            ) : (
              <button
                type="button"
                onClick={() => { setIsCropping(true); setCropRect(null); setCropError(''); }}
                className="flex items-center gap-2 rounded-xl bg-slate-800 px-4 py-2.5 text-sm font-semibold text-slate-100 hover:bg-slate-700"
              >
                <Crop className="h-4 w-4" /> Crop image
              </button>
            )
          )}

          {croppedImage && (
            <>
              <button
                type="button"
                onClick={resetCrop}
                className="flex items-center gap-2 rounded-xl bg-slate-800 px-4 py-2.5 text-sm font-semibold text-slate-100 hover:bg-slate-700"
              >
                <RotateCcw className="h-4 w-4" /> Crop again
              </button>
              <button
                type="button"
                onClick={() => downloadImage(croppedImage, `roomchat-crop-${Date.now()}.png`)}
                className="flex items-center gap-2 rounded-xl bg-violet-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-violet-500"
              >
                <Download className="h-4 w-4" /> Save cropped image
              </button>
            </>
          )}

          {allowDownload && !croppedImage && (
            <button
              type="button"
              onClick={() => downloadImage(imageUrl, `roomchat-image-${Date.now()}`)}
              className="flex items-center gap-2 rounded-xl bg-slate-800 px-4 py-2.5 text-sm font-semibold text-slate-100 hover:bg-slate-700"
            >
              <Download className="h-4 w-4" /> Open Full Resolution
            </button>
          )}
        </div>
        {isCropping && (
          <p className="mt-2 text-center text-xs text-slate-400">
            Drag on the image to select the part you want to keep.
          </p>
        )}
      </div>
    </div>
  );
}
