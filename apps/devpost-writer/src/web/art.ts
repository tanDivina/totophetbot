// The illustration on the first screen. Both files live in public/art/. The still is 1600 px
// wide and doubles as the video poster and as the picture under reduced motion. The video is a
// silent 1280 x 720 loop. The first screen (the sources screen) is the only place that shows them.

export const HERO_STILL = "/art/builder.webp";
export const HERO_VIDEO = "/art/builder-loop.mp4";

/** Pixel sizes of the files, so the browser can reserve the box before they load. */
export const HERO_STILL_SIZE = { width: 1600, height: 900 } as const;
export const HERO_VIDEO_SIZE = { width: 1280, height: 720 } as const;
