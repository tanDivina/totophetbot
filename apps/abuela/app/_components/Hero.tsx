"use client";

import { useEffect, useState } from "react";

const STILL = "/art/abuela.webp";
const LOOP = "/art/abuela-loop.mp4";

/**
 * The paper-collage illustration on the first screen. It is decoration only, so the whole frame
 * is hidden from screen readers. The still is always in the page and holds the space (16:9), so
 * nothing moves when the video arrives. The silent loop is added after the page is mounted, and
 * only when the person has not asked for reduced motion.
 */
export function Hero() {
  const [playLoop, setPlayLoop] = useState(false);

  useEffect(() => {
    if (typeof window.matchMedia !== "function") {
      setPlayLoop(true);
      return;
    }
    const query = window.matchMedia("(prefers-reduced-motion: reduce)");
    const update = () => setPlayLoop(!query.matches);
    update();
    query.addEventListener("change", update);
    return () => query.removeEventListener("change", update);
  }, []);

  return (
    <div className="art" aria-hidden="true">
      <div className="art-paper">
        <div className="art-picture">
          <img className="art-media" src={STILL} width={1600} height={900} alt="" decoding="async" />
          {playLoop ? (
            <video
              className="art-media art-video"
              src={LOOP}
              poster={STILL}
              width={1280}
              height={720}
              autoPlay
              muted
              loop
              playsInline
              preload="metadata"
              tabIndex={-1}
              disablePictureInPicture
            />
          ) : null}
        </div>
      </div>
    </div>
  );
}
