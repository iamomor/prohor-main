"use client";
import { useEffect, useRef } from "react";
export function PageThumbnail({ file }: { file: File }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    let active = true;
    void createImageBitmap(file, { resizeWidth: 96, resizeQuality: "low" }).then(image => {
      const target = canvas.current;
      if (active && target) {
        target.width = 96; target.height = Math.max(1, Math.round(96 * image.height / image.width));
        target.height = Math.min(144, target.height);
        target.getContext("2d")?.drawImage(image, 0, 0, target.width, target.height);
      }
      image.close();
    }).catch(() => undefined);
    return () => { active = false; };
  }, [file]);
  return <canvas ref={canvas} width={96} height={128} aria-hidden="true" className="max-w-full" />;
}
