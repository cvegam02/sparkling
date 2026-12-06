'use strict';

// Markup for the home page sections. Takes the same `ctx` as
// scripts/render-page.js (assetBase, routeUrl, contentFor, imageSize,
// areasServed).

const { ACCENT_CYCLE, accentFor, star, mediaCard, videoTag } = require('./markup.js');

const SERVICE_ACCENTS = { clean: 'pink', paint: 'blue', repairs: 'gold', garden: 'green' };

// Four situations, each keyed to one of the logo's door colors.
function renderPaths(paths, locale, ctx) {
  return paths
    .map((p) => {
      const href = p.linkRouteId ? ctx.routeUrl(p.linkRouteId, locale) : '#contact';
      const items = p.items.map((item) => `            <li>${star('checklist-star')}<span>${item}</span></li>`).join('\n');
      return `        <article class="path lift accent-${accentFor(p.slug)}">
          <span class="accent-bar" aria-hidden="true"></span>
          <h3>${p.title}</h3>
          <p class="path-highlight">${p.highlight}</p>
          <p>${p.body}</p>
          <ul class="checklist checklist--small">
${items}
          </ul>
          <a class="text-link" href="${href}">${p.ctaLabel}</a>
        </article>`;
    })
    .join('\n');
}

function renderCostList(items) {
  return items
    .map(
      (item) => `          <div class="lift">
            <dt>${item.label}</dt>
            <dd>${item.body}</dd>
          </div>`
    )
    .join('\n');
}

// Each card links to its service page and borrows that page's hero clip,
// which plays while the card is hovered or focused.
function renderServiceCards(items, locale, ctx) {
  return items
    .map((item) => {
      if (!item.linkRouteId) throw new Error(`home services card "${item.slug}" has no linkRouteId`);
      const href = ctx.routeUrl(item.linkRouteId, locale);
      if (!href) throw new Error(`home services card "${item.slug}" links to unknown route "${item.linkRouteId}"`);
      const target = ctx.contentFor(item.linkRouteId, locale);
      return mediaCard({
        assetBase: ctx.assetBase,
        href,
        title: item.title,
        body: item.body,
        accent: SERVICE_ACCENTS[item.slug] || 'blue',
        image: item.image,
        alt: item.alt,
        size: ctx.imageSize(item.image),
        video: target.heroVideo || null
      });
    })
    .join('\n');
}

// A real sequence, so the numbers carry meaning.
function renderHowSteps(steps) {
  return steps
    .map(
      (step, i) => `        <li class="step lift accent-${ACCENT_CYCLE[i % ACCENT_CYCLE.length]}">
          <span class="step-number" aria-hidden="true">${i + 1}</span>
          <span>${step}</span>
        </li>`
    )
    .join('\n');
}

// Scrolling band of services (in their door colors) and the cities served.
// Decorative: the same words are on the page as real links.
function renderTicker(serviceItems, areasServed) {
  const words = [
    ...serviceItems.map((item) => ({ word: item.title, accent: SERVICE_ACCENTS[item.slug] || 'blue' })),
    ...areasServed.map((area) => ({ word: area, accent: 'white' }))
  ];
  const run = words
    .map(({ word, accent }) => `<span class="ticker-item">${word}${star(`ticker-star accent-${accent}`)}</span>`)
    .join('');
  // Two identical runs so the track can loop seamlessly at -50%.
  return run + run;
}

// "$140,000" -> 140 (thousands), so CSS can count the figure up as it
// scrolls into view. Any other format is shown as is.
function parseThousands(price) {
  const match = /^\$(\d{1,3}),000$/.exec(price || '');
  return match ? Number(match[1]) : null;
}

function renderResultsFigure(results) {
  const from = parseThousands(results.beforePrice);
  const to = parseThousands(results.afterPrice);
  if (from == null || to == null) return results.afterPrice;
  return `<span class="count" style="--from:${from};--to:${to}" aria-hidden="true"></span><span class="sr-only">${results.afterPrice}</span>`;
}

function renderResultsMedia(results, ctx) {
  if (!results.image) return '';
  const size = ctx.imageSize(results.image);
  return `      <div class="results-media wipe">
        <img src="${ctx.assetBase}/assets/img/${results.image}" alt="${results.alt || ''}" width="${size.width}" height="${size.height}" loading="lazy">
      </div>`;
}

// Closing band: a muted clip plays behind the copy while it is on screen
// (see [data-autoplay-visible] in assets/js/main.js).
function renderClosingMedia(closing, ctx) {
  if (!closing || !closing.image) return '';
  const size = ctx.imageSize(closing.image);
  const clip = closing.video
    ? videoTag(ctx.assetBase, closing.video, { className: 'closing-video' }).replace('<video ', '<video data-autoplay-visible ')
    : '';
  return `    <img class="closing-media" src="${ctx.assetBase}/assets/img/${closing.image}" alt="" width="${size.width}" height="${size.height}" loading="lazy">
    ${clip}`;
}

module.exports = {
  renderPaths,
  renderCostList,
  renderServiceCards,
  renderHowSteps,
  renderTicker,
  renderResultsFigure,
  renderResultsMedia,
  renderClosingMedia
};
