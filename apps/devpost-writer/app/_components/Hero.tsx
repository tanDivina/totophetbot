"use client";

import { useEffect, useRef, useState } from "react";
import {
  HERO_STILL,
  HERO_STILL_SIZE,
  HERO_VIDEO,
  HERO_VIDEO_SIZE,
} from "../../src/web/art.js";
import { COPY } from "../../src/web/copy.js";

const REDUCED = "(prefers-reduced-motion: reduce)";

/**
 * The picture on the first screen, in a torn-paper frame held by two strips of tape. The still
 * is always there: it is the first thing drawn, the poster of the video, and the only picture
 * for a person who asked for reduced motion. The silent loop is added after the page loads and
 * only when motion is welcome. The video is decorative, so screen readers skip it.
 */
export function Hero() {
  const [motion, setMotion] = useState(false);
  const video = useRef<HTMLVideoElement | null>(null);

  useEffect(() => {
    const query = window.matchMedia(REDUCED);
    const update = () => setMotion(!query.matches);
    update();
    query.addEventListener("change", update);
    return () => query.removeEventListener("change", update);
  }, []);

  // React sets `muted` as a property, which is enough for autoplay. Start it by hand too, for
  // browsers that wait; a refusal (data saver, low power mode) leaves the poster showing.
  useEffect(() => {
    const element = video.current;
    if (!motion || element === null) return;
    element.muted = true;
    element.play().catch(() => undefined);
  }, [motion]);

  return (
    <figure className="hero-art">
      <div className="art">
        <div className="art-media">
          <img
            src={HERO_STILL}
            alt={COPY.heroAlt}
            width={HERO_STILL_SIZE.width}
            height={HERO_STILL_SIZE.height}
            decoding="async"
            fetchPriority="high"
          />
          {motion ? (
            <video
              ref={video}
              src={HERO_VIDEO}
              poster={HERO_STILL}
              width={HERO_VIDEO_SIZE.width}
              height={HERO_VIDEO_SIZE.height}
              autoPlay
              muted
              loop
              playsInline
              disablePictureInPicture
              tabIndex={-1}
              aria-hidden="true"
            />
          ) : null}
        </div>
        <i className="tape tape-a" aria-hidden="true" />
        <i className="tape tape-b" aria-hidden="true" />
      </div>
    </figure>
  );
}
