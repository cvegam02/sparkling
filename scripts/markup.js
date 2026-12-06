'use strict';

// Small markup building blocks shared by every page renderer: the brand's
// four-point sparkle, the logo "stage" (logo + halo + sparkles), accent
// colors per page theme and the word-by-word headline reveal.

// The four-point star used for sparkles and checklist bullets.
const STAR_PATH = 'M12 0C12 7 17 12 24 12C17 12 12 17 12 24C12 17 7 12 0 12C7 12 12 7 12 0Z';

// Each page theme borrows one of the logo's four door colors. Pages with no
// theme (areas, calculator) fall back to blue.
const THEME_ACCENTS = {
  clean: 'pink',
  presale: 'pink',
  vacant: 'pink',
  paint: 'blue',
  movein: 'blue',
  repairs: 'gold',
  inherited: 'gold',
  garden: 'green',
  snowbird: 'green'
};

// Every valid content `theme` value.
const THEMES = Object.keys(THEME_ACCENTS);

// Home "paths" and step numbers cycle through the door colors in logo order.
const ACCENT_CYCLE = ['pink', 'blue', 'gold', 'green'];

const WHATSAPP_ICON =
  '<svg class="icon-whatsapp" viewBox="0 0 32 32" aria-hidden="true"><path d="M16.001 3C9.383 3 4 8.383 4 15c0 2.386.703 4.612 1.912 6.482L4 29l7.72-1.876A11.94 11.94 0 0 0 16 27c6.617 0 12-5.383 12-12S22.617 3 16.001 3zm0 21.818c-1.94 0-3.766-.516-5.35-1.415l-.384-.222-4.583 1.115 1.128-4.463-.25-.397A9.78 9.78 0 0 1 6.182 15c0-5.42 4.398-9.818 9.818-9.818S25.818 9.58 25.818 15 21.42 24.818 16 24.818zm5.4-7.36c-.296-.148-1.75-.864-2.022-.963-.272-.099-.47-.148-.668.148-.198.297-.767.963-.94 1.161-.173.198-.346.223-.642.075-.297-.148-1.253-.462-2.386-1.472-.882-.787-1.478-1.76-1.65-2.057-.173-.297-.018-.457.13-.605.134-.133.297-.347.446-.52.148-.173.198-.297.297-.495.099-.198.05-.372-.025-.52-.075-.148-.668-1.61-.915-2.205-.24-.578-.485-.5-.668-.51l-.57-.01c-.198 0-.52.075-.792.372-.272.297-1.04 1.017-1.04 2.48 0 1.463 1.065 2.876 1.213 3.074.148.198 2.096 3.2 5.076 4.487.709.306 1.262.489 1.694.625.712.227 1.36.195 1.873.118.571-.085 1.75-.715 1.997-1.406.247-.69.247-1.282.173-1.406-.074-.124-.272-.198-.568-.347z"/></svg>';

const PIN_ICON =
  '<svg class="icon-pin" viewBox="0 0 24 24" aria-hidden="true"><path d="M12 21s-6.5-5.6-6.5-11A6.5 6.5 0 0 1 18.5 10c0 5.4-6.5 11-6.5 11z"/><circle cx="12" cy="10" r="2.3"/></svg>';

function accentFor(theme) {
  return THEME_ACCENTS[theme] || 'blue';
}

function star(className) {
  return `<svg class="${className}" viewBox="0 0 24 24" aria-hidden="true"><path d="${STAR_PATH}"/></svg>`;
}

// Six sparkles placed around the logo; positions, sizes, colors and delays
// live in main.css (.spark--1 … .spark--6) so markup stays the same
// everywhere the stage appears.
function logoStage(assetBase, alt, sizeClass) {
  const sparks = [1, 2, 3, 4, 5, 6].map((n) => `        ${star(`spark spark--${n}`)}`).join('\n');
  return `      <div class="logo-stage ${sizeClass}">
        <span class="logo-halo" aria-hidden="true"></span>
        <span class="logo-enter">
          <img class="logo-float" src="${assetBase}/assets/img/logo-mark-720.webp" alt="${alt}" width="720" height="720">
        </span>
${sparks}
      </div>`;
}

const VIDEO_MIME_TYPES = { '.mp4': 'video/mp4', '.webm': 'video/webm' };

function videoType(file) {
  const ext = file.slice(file.lastIndexOf('.'));
  return VIDEO_MIME_TYPES[ext] || 'video/mp4';
}

// Muted, looping, decorative clip. `startAt` adds a media fragment so a clip
// with no poster image still shows a real frame instead of a blank box.
function videoTag(assetBase, file, { className = '', preload = 'none', startAt = null } = {}) {
  const fragment = startAt == null ? '' : `#t=${startAt}`;
  return `<video class="${className}" muted loop playsinline preload="${preload}" aria-hidden="true"><source src="${assetBase}/assets/video/${file}${fragment}" type="${videoType(file)}"></video>`;
}

// Photo card that plays its clip while hovered or focused (see the
// [data-hover-video] handler in assets/js/main.js). Used by the home
// services grid and every "you might also need" block.
function mediaCard({ assetBase, href, title, body, accent, image, alt, size, video }) {
  let media;
  if (image) {
    const clip = video ? videoTag(assetBase, video, { className: 'media-card-video' }) : '';
    media = `<img src="${assetBase}/assets/img/${image}" alt="${alt}" width="${size.width}" height="${size.height}" loading="lazy">${clip}`;
  } else if (video) {
    media = videoTag(assetBase, video, { className: 'media-card-video is-poster', preload: 'metadata', startAt: 0.1 });
  } else {
    media = star('media-card-star');
  }
  const bodyHtml = body ? `\n          <span class="media-card-body">${body}</span>` : '';
  return `        <a class="media-card accent-${accent}" href="${href}"${video ? ' data-hover-video' : ''}>
          <span class="media-card-media${image || video ? '' : ' media-card-media--empty'} wipe">${media}</span>
          <span class="media-card-title"><span class="accent-bar" aria-hidden="true"></span>${title}</span>${bodyHtml}
        </a>`;
}

// Wraps every word of a headline in a masked span so CSS can slide the words
// up one after another. Headlines that already contain markup are returned
// untouched rather than risk splitting inside a tag.
function splitWords(html, startMs = 300, stepMs = 70) {
  if (html.includes('<')) return html;
  return html
    .trim()
    .split(/\s+/)
    .map((word, i) => `<span class="word"><span style="--d:${startMs + i * stepMs}ms">${word}</span></span>`)
    .join(' ');
}

module.exports = {
  STAR_PATH,
  THEMES,
  ACCENT_CYCLE,
  WHATSAPP_ICON,
  PIN_ICON,
  accentFor,
  star,
  logoStage,
  splitWords,
  videoType,
  videoTag,
  mediaCard
};
