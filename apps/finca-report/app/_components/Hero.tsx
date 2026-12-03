"use client";

import { useEffect, useRef, useState } from "react";

/**
 * The picture on the first screen: a paper collage of a cacao farmer speaking into his phone. It is
 * decoration only, so the whole block is hidden from screen readers and the page title says what the
 * screen is for. The still is always drawn. The silent loop is added on top of it only when the
 * person has not asked for less motion, so nobody who asked for a still downloads or plays the video.
 */
export function Hero() {
  const [animate, setAnimate] = useState(false);
  const video = useRef<HTMLVideoElement | null>(null);

  useEffect(() => {
    const query = window.matchMedia("(prefers-reduced-motion: reduce)");
    const update = () => setAnimate(!query.matches);
    update();
    query.addEventListener("change", update);
    return () => query.removeEventListener("change", update);
  }, []);

  // React sets `muted` as a property, so ask once more, in case the browser wants it before autoplay.
  useEffect(() => {
    const node = video.current;
    if (!node) return;
    node.muted = true;
    node.play().catch(() => {
      // Autoplay refused (for example in a battery saver mode). The still stays on screen.
    });
  }, [animate]);

  return (
    <div className="hero-art" aria-hidden="true">
      <div className="hero-media">
        <img
          src="/art/finca.webp"
          alt=""
          width={1600}
          height={900}
          decoding="async"
          fetchPriority="high"
        />
        {animate ? (
          <video
            ref={video}
            className="hero-video"
            src="/art/finca-loop.mp4"
            poster="/art/finca.webp"
            width={1280}
            height={720}
            autoPlay
            muted
            loop
            playsInline
            disablePictureInPicture
            tabIndex={-1}
          />
        ) : null}
      </div>
      <i className="hero-tape tape-a" />
      <i className="hero-tape tape-b" />
    </div>
  );
}
