'use strict';

// Markup for interior pages (services, situations, areas) plus the pieces
// other templates reuse: hero background video, motion toggle, area pills,
// related-page cards and the closing call to action.
//
// Every renderer takes a `ctx` built in scripts/build.js:
//   ctx.assetBase              path prefix for /assets
//   ctx.routeUrl(id, locale)   absolute URL of a route (null if unknown)
//   ctx.contentFor(id, locale) that route's content JSON
//   ctx.imageSize(file)        { width, height } of an image in assets/img
//   ctx.areasServed            ['Ocala', ...]
//   ctx.pricing                pricing.config.js

const { computeQuote } = require('../assets/js/quote-calculator.js');
const { WHATSAPP_ICON, PIN_ICON, ACCENT_CYCLE, accentFor, star, mediaCard, videoType } = require('./markup.js');

const EXPAND_ICON =
  '<svg class="evidence-zoom-icon" viewBox="0 0 24 24" aria-hidden="true"><polyline points="4,9 4,4 9,4"/><polyline points="15,4 20,4 20,9"/><polyline points="20,15 20,20 15,20"/><polyline points="9,20 4,20 4,15"/></svg>';

const PAUSE_ICON = '<svg class="icon-pause" viewBox="0 0 14 14" aria-hidden="true"><path d="M3 1.5h3v11H3zM8 1.5h3v11H8z"/></svg>';
const PLAY_ICON = '<svg class="icon-play" viewBox="0 0 14 14" aria-hidden="true"><path d="M3 1.5v11l9.5-5.5z"/></svg>';

function fill(template, values) {
  return template.replace(/\{(\w+)\}/g, (match, key) => (key in values ? values[key] : match));
}

function formatMoney(cents) {
  return (cents / 100).toLocaleString('en-US', { style: 'currency', currency: 'USD' });
}

function areaSlug(area) {
  return area.toLowerCase().replace(/\s+/g, '-');
}

// Full-bleed background video behind a hero. Loops by default; set
// `heroVideoLoop: false` to play once, optionally pairing it with
// `heroEndReveal: "<element id>"` so assets/js/main.js can reveal that
// element once the "ended" event fires.
function renderHeroBackground(content, assetBase) {
  if (!content.heroVideo) return '';
  const poster = content.heroImage ? ` poster="${assetBase}/assets/img/${content.heroImage}"` : '';
  const loopAttr = content.heroVideoLoop === false ? '' : ' loop';
  const revealAttr = content.heroEndReveal ? ` data-reveal-on-end="${content.heroEndReveal}"` : '';
  return `    <video class="hero-video" width="1280" height="720"${poster} aria-label="${content.heroVideoAlt || ''}" autoplay muted${loopAttr} playsinline preload="auto"${revealAttr}>
      <source src="${assetBase}/assets/video/${content.heroVideo}" type="${videoType(content.heroVideo)}">
    </video>
    <span class="hero-shade" aria-hidden="true"></span>
    <span class="hero-beam" aria-hidden="true"></span>`;
}

// Pause/play for everything that moves on its own inside a hero (WCAG
// 2.2.2). Wired up by [data-motion-toggle] in assets/js/main.js.
function renderMotionToggle(common) {
  return `    <button class="motion-toggle" type="button" aria-pressed="false" data-motion-toggle data-label-pause="${common.motion.pause}" data-label-play="${common.motion.play}">${PAUSE_ICON}${PLAY_ICON}<span>${common.motion.pause}</span></button>`;
}

function renderBreadcrumb(homeUrl, common, currentLabel) {
  return `        <nav class="breadcrumb reveal-up" style="--d:150ms" aria-label="${common.nav.breadcrumb}">
          <ol>
            <li><a href="${homeUrl}">${common.nav.home}</a></li>
            <li aria-current="page">${currentLabel}</li>
          </ol>
        </nav>`;
}

function renderChecklist(items, className) {
  const rows = items.map((item) => `        <li class="lift">${star('checklist-star')}<span>${item}</span></li>`).join('\n');
  return `      <ul class="checklist ${className}">\n${rows}\n      </ul>`;
}

// Sections with a checklist read as "what's included": heading on the left,
// big checklist on the right. Sections without one are a single statement,
// set large on the sky band.
function renderSections(sections) {
  return sections
    .map((section) => {
      if (Array.isArray(section.items) && section.items.length) {
        return `  <section class="section">
    <div class="wrap split">
      <div class="split-lead lift">
        <h2 class="section-title">${section.heading}</h2>
        <p class="section-lead">${section.body}</p>
      </div>
${renderChecklist(section.items, 'checklist--large split-rest')}
    </div>
  </section>`;
      }
      return `  <section class="section-sky">
    <div class="wrap split">
      <h2 class="section-title split-lead lift">${section.heading}</h2>
      <p class="statement split-rest lift">${section.body}</p>
    </div>
  </section>`;
    })
    .join('\n');
}

// Proof-of-work block: a looping video when the content provides one,
// otherwise a before/after photo (every evidence photo is a left/right
// before/after composite) that opens in a native <dialog> lightbox.
function renderEvidence(evidence, common, ctx) {
  if (!evidence || (!evidence.image && !evidence.video)) return '';
  const posterSrc = evidence.image ? `${ctx.assetBase}/assets/img/${evidence.image}` : '';
  const alt = evidence.alt || '';
  const heading = evidence.heading ? `      <h2 class="section-title lift">${evidence.heading}</h2>\n` : '';
  const caption = evidence.caption ? `\n        <figcaption class="evidence-caption">${evidence.caption}</figcaption>` : '';

  if (evidence.video) {
    return `  <section class="section">
    <div class="wrap">
${heading}      <figure class="evidence">
        <video class="evidence-video wipe" width="1536" height="1024"${posterSrc ? ` poster="${posterSrc}"` : ''} aria-label="${alt}" autoplay muted loop playsinline controls preload="metadata">
          <source src="${ctx.assetBase}/assets/video/${evidence.video}" type="${videoType(evidence.video)}">
        </video>${caption}
      </figure>
    </div>
  </section>`;
  }

  const size = ctx.imageSize(evidence.image);
  return `  <section class="section">
    <div class="wrap">
${heading}      <figure class="evidence">
        <button type="button" class="evidence-trigger wipe" data-lightbox-trigger aria-label="${common.evidence.expandLabel}">
          <img class="evidence-photo" src="${posterSrc}" alt="${alt}" width="${size.width}" height="${size.height}" loading="lazy">
          <span class="evidence-tag evidence-tag--before" aria-hidden="true">${common.evidence.beforeLabel}</span>
          <span class="evidence-tag evidence-tag--after" aria-hidden="true">${common.evidence.afterLabel}</span>
          ${EXPAND_ICON}
        </button>${caption}
      </figure>
    </div>
  </section>
  <dialog class="lightbox">
    <button type="button" class="lightbox-close" data-lightbox-close aria-label="${common.evidence.closeLabel}">&times;</button>
    <img class="lightbox-photo" src="${posterSrc}" alt="${alt}">
  </dialog>`;
}

// A worked example of the calculator's default selection, priced with the
// same code the calculator runs. Renders nothing when any default item has
// no price yet, so it never shows a made-up number.
function renderMiniReceipt(locale, ctx) {
  const pricing = ctx.pricing;
  const { form, result } = ctx.contentFor('quote-calculator', locale);
  const type = form.cleaningTypes[0];
  const area = form.areaOptions[0];
  const counts = {};
  for (const [id, rule] of Object.entries(pricing.rooms)) counts[id] = rule.default || 0;
  for (const [id, rule] of Object.entries(pricing.extras)) counts[id] = rule.kind === 'toggle' ? 0 : rule.default || 0;

  const quote = computeQuote({ type: type.value, area: area.value, counts }, pricing);
  if (quote.totalCents == null) return '';

  const labelFor = (line) => {
    if (line.key === 'base') return fill(result.basePriceLabel, { type: type.label });
    if (line.key === 'travel') return fill(result.travelLabel, { area: area.label });
    const item = form.rooms.find((r) => r.id === line.key) || form.extras.find((e) => e.id === line.key);
    return `${item ? item.label : line.key} (${line.qty})`;
  };
  const rows = quote.lines
    .map((line) => `          <div><dt>${labelFor(line)}</dt><dd>${formatMoney(line.cents)}</dd></div>`)
    .join('\n');

  return `      <div class="mini-receipt lift">
        <span class="receipt-stripe" aria-hidden="true"></span>
        <h3>${result.heading}</h3>
        <dl class="mini-receipt-lines">
${rows}
        </dl>
        <p class="mini-receipt-total"><span>${result.totalLabel}</span><span>${formatMoney(quote.totalCents)}</span></p>
      </div>`;
}

// Closing call to action. The page's own `cta` (heading, body, primary)
// overrides the shared copy in common.json. `primary: "quote"` leads with
// the cleaning calculator (and shows a priced example); "whatsapp" leads
// with WhatsApp (the calculator only prices cleaning); "whatsapp+quote"
// keeps the calculator as a secondary option.
function renderServiceCta(content, common, whatsappHref, locale, ctx) {
  const cta = { ...common.serviceCta, ...(content.cta || {}) };
  const quoteHref = ctx.routeUrl('quote-calculator', locale);
  const quoteBtn = (cls) => `          <a class="btn ${cls}" href="${quoteHref}">${common.serviceCta.quoteLabel}</a>`;
  const whatsappBtn = (cls) =>
    `          <a class="btn ${cls}" href="${whatsappHref}" target="_blank" rel="noopener">${WHATSAPP_ICON}${content.whatsappLabel || common.footer.whatsappLabel}</a>`;
  const primary = cta.primary || 'quote';
  const buttons = {
    quote: [quoteBtn('btn-light'), whatsappBtn('btn-glass')],
    whatsapp: [whatsappBtn('btn-light')],
    'whatsapp+quote': [whatsappBtn('btn-light'), quoteBtn('btn-glass')]
  }[primary];
  if (!buttons) throw new Error(`unknown cta.primary "${cta.primary}"`);
  const receipt = primary === 'quote' ? renderMiniReceipt(locale, ctx) : '';

  return `  <section class="cta-band">
    ${star('spark spark--band-1')}
    ${star('spark spark--band-2')}
    ${star('spark spark--band-3')}
    <div class="wrap cta-band-inner${receipt ? '' : ' cta-band-inner--solo'}">
      <div class="cta-band-copy lift">
        <h2 class="section-title">${cta.heading}</h2>
        <p>${cta.body}</p>
        <div class="cta-row">
${buttons.join('\n')}
        </div>
      </div>${receipt ? `\n${receipt}` : ''}
    </div>
  </section>`;
}

// Hero buttons follow the same `cta.primary` rule as the closing band.
// Glass buttons only read on the dark video hero; the light hero uses an
// outlined button instead.
function renderHeroCtas(content, common, whatsappHref, locale, ctx, onDark) {
  const primary = (content.cta && content.cta.primary) || 'quote';
  const secondary = onDark ? 'btn-glass' : 'btn-line';
  const quote = (cls) => `          <a class="btn ${cls}" href="${ctx.routeUrl('quote-calculator', locale)}">${common.serviceCta.quoteLabel}</a>`;
  const whatsapp = (cls) =>
    `          <a class="btn ${cls}" href="${whatsappHref}" target="_blank" rel="noopener">${WHATSAPP_ICON}${content.whatsappLabel || common.footer.whatsappLabel}</a>`;
  const buttons = {
    quote: [quote('btn-pink'), whatsapp(secondary)],
    whatsapp: [whatsapp('btn-jade')],
    'whatsapp+quote': [whatsapp('btn-jade'), quote(secondary)]
  }[primary];
  if (!buttons) throw new Error(`unknown cta.primary "${primary}"`);
  return buttons.join('\n');
}

function renderAreaPills(locale, ctx) {
  return ctx.areasServed
    .map((area) => {
      const href = ctx.routeUrl(`areas/${areaSlug(area)}`, locale) || '#areas';
      return `        <li><a class="pill" href="${href}">${PIN_ICON}${area}</a></li>`;
    })
    .join('\n');
}

function renderAreasSection(heading, locale, ctx) {
  return `  <section class="section" id="areas">
    <div class="wrap split split--center">
      <h2 class="section-title split-lead lift">${heading}</h2>
      <ul class="pill-list split-rest lift">
${renderAreaPills(locale, ctx)}
      </ul>
    </div>
  </section>`;
}

// One card per related page: its photo (hero image, else its before/after
// photo), its clip on hover, and its headline as the teaser.
function renderRelatedCards(relatedIds, locale, ctx) {
  return relatedIds
    .map((id, i) => {
      const target = ctx.contentFor(id, locale);
      if (!target) throw new Error(`relatedPages references unknown route id "${id}"`);
      const evidence = target.evidence || {};
      const image = target.heroImage || evidence.image || null;
      const alt = target.heroImage ? target.heroImageAlt || '' : evidence.alt || '';
      return mediaCard({
        assetBase: ctx.assetBase,
        href: ctx.routeUrl(id, locale),
        // Page titles carry a " | Rosa's Sparkling ..." suffix for SEO.
        title: target.navLabel || target.title.split(' | ')[0],
        body: target.h1,
        accent: target.theme ? accentFor(target.theme) : ACCENT_CYCLE[i % ACCENT_CYCLE.length],
        image,
        alt,
        size: image ? ctx.imageSize(image) : null,
        video: target.heroVideo || null
      });
    })
    .join('\n');
}

module.exports = {
  renderHeroBackground,
  renderMotionToggle,
  renderBreadcrumb,
  renderChecklist,
  renderSections,
  renderEvidence,
  renderServiceCta,
  renderHeroCtas,
  renderAreaPills,
  renderAreasSection,
  renderRelatedCards
};
