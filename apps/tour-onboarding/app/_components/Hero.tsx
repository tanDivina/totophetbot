"use client";

import { useEffect, useRef } from "react";

export const HERO_STILL = "/art/tour.webp";
export const HERO_VIDEO = "/art/tour-loop.mp4";

/**
 * A decorative paper-collage picture for the first screen only: a quiet looping video, with the
 * still as its poster. Under "reduce motion" the video is hidden and paused, and only the still shows.
 * The picture adds nothing the text does not say, so it is hidden from screen readers.
 */
export function Hero() {
  const video = useRef<HTMLVideoElement>(null);

  useEffect(() => {
    const element = video.current;
    if (!element || typeof window.matchMedia !== "function") return;
    const query = window.matchMedia("(prefers-reduced-motion: reduce)");
    element.muted = true;
    const apply = () => {
      if (query.matches) {
        element.pause();
        return;
      }
      const started = element.play() as Promise<void> | undefined;
      if (started) started.catch(() => undefined);
    };
    apply();
    query.addEventListener("change", apply);
    return () => query.removeEventListener("change", apply);
  }, []);

  return (
    <div className="hero-art" aria-hidden="true">
      <div className="hero-frame">
        <div className="hero-media">
          <img
            className="hero-still"
            src={HERO_STILL}
            alt=""
            width={1600}
            height={900}
            decoding="async"
            fetchPriority="high"
          />
          <video
            ref={video}
            className="hero-video"
            poster={HERO_STILL}
            width={1280}
            height={720}
            autoPlay
            muted
            loop
            playsInline
            tabIndex={-1}
          >
            <source src={HERO_VIDEO} type="video/mp4" />
          </video>
        </div>
        <i className="hero-tape tape-a" />
        <i className="hero-tape tape-b" />
      </div>
    </div>
  );
}
