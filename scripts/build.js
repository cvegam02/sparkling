'use strict';

const fs = require('fs');
const path = require('path');
const { URL } = require('url');

const config = require('../site.config.js');
const pricingConfig = require('../pricing.config.js');
const { validateContent, collectAltTextWarnings } = require('./validate.js');
const { renderSocialMeta, buildLocalBusinessJsonLd } = require('./seo.js');
const { THEMES, WHATSAPP_ICON, accentFor, logoStage, splitWords } = require('./markup.js');
const page = require('./render-page.js');
const home = require('./render-home.js');

const ROOT = path.join(__dirname, '..');
// PREVIEW_OUT_DIR/PREVIEW_BASE_URL let `npm run preview` build a local copy
// that links to itself on localhost instead of the production baseUrl, so
// clicking a link while reviewing doesn't jump off to a domain that isn't
// live yet. Plain `npm run build` (no env vars set) is unaffected.
const DIST = path.join(ROOT, process.env.PREVIEW_OUT_DIR || 'dist');
const BASE_URL = process.env.PREVIEW_BASE_URL || config.baseUrl;

// GitHub Pages project sites are served under a subpath (e.g.
// https://user.github.io/repo/), so every asset reference must be prefixed
// with that subpath rather than assuming the site lives at the domain root.
const ASSET_BASE = new URL(BASE_URL).pathname.replace(/\/$/, '');

// Absolute URLs for <head> metadata (Open Graph, JSON-LD), which crawlers and
// link-preview bots require to be fully qualified rather than root-relative.
const SITE_ROOT = BASE_URL.replace(/\/$/, '');
const SHARE_IMAGE_URL = `${SITE_ROOT}/assets/img/og-image.jpg`;
const LOGO_URL = `${SITE_ROOT}/assets/img/logo-no-bg.png`;

// Each template loads main.css plus its own stylesheet from assets/css.
const PAGE_STYLESHEETS = { home: 'home', page: 'page', calculator: 'calculator', 404: 'not-found' };

function readJson(filePath) {
  if (!fs.existsSync(filePath)) {
    throw new Error(`Missing content file: ${path.relative(ROOT, filePath)}`);
  }
  return JSON.parse(fs.readFileSync(filePath, 'utf8'));
}

function readTemplate(name) {
  return fs.readFileSync(path.join(ROOT, 'templates', `${name}.html`), 'utf8');
}

function render(template, values) {
  return template.replace(/\{\{\s*(\w+)\s*\}\}/g, (match, key) => {
    if (!(key in values)) {
      throw new Error(`Missing value for template token "${key}"`);
    }
    return values[key];
  });
}

function copyDir(src, dest) {
  fs.mkdirSync(dest, { recursive: true });
  for (const entry of fs.readdirSync(src, { withFileTypes: true })) {
    const srcPath = path.join(src, entry.name);
    const destPath = path.join(dest, entry.name);
    if (entry.isDirectory()) {
      copyDir(srcPath, destPath);
    } else {
      fs.copyFileSync(srcPath, destPath);
    }
  }
}

// --- routing helpers ------------------------------------------------------

function routeSegments(route, locale) {
  const localePrefix = locale === config.defaultLocale ? [] : [locale];
  const slugSegments = route.slug ? route.slug.split('/').filter(Boolean) : [];
  return [...localePrefix, ...slugSegments];
}

function urlPathFromSegments(segments) {
  return segments.length ? `/${segments.join('/')}/` : '/';
}

function absoluteUrl(route, locale) {
  const base = BASE_URL.replace(/\/$/, '');
  return base + urlPathFromSegments(routeSegments(route, locale));
}

// --- content loading --------------------------------------------------------

function loadAllContent() {
  // contentByRoute[route.id][locale] = { content, file }
  const contentByRoute = {};
  const pagesForValidation = [];

  for (const route of config.routes) {
    contentByRoute[route.id] = {};
    for (const locale of config.locales) {
      const slugPath = route.slug ? route.slug : route.id;
      const filePath = path.join(ROOT, 'content', locale, `${slugPath}.json`);
      const content = readJson(filePath);
      const relFile = path.relative(ROOT, filePath);

      contentByRoute[route.id][locale] = { content, file: relFile };
      pagesForValidation.push({ locale, file: relFile, content });
    }
  }

  return { contentByRoute, pagesForValidation };
}

function loadCommonContent() {
  const commonByLocale = {};
  for (const locale of config.locales) {
    commonByLocale[locale] = readJson(path.join(ROOT, 'content', locale, 'common.json'));
  }
  return commonByLocale;
}

function getRoute(id) {
  return config.routes.find((r) => r.id === id);
}

// Intrinsic pixel size of a WebP in assets/img, read from its header, so
// width/height attributes match the real file (prevents layout shift and
// wrong aspect hints). Falls back to 1536x1024 for other formats.
function imageSize(file) {
  const buf = fs.readFileSync(path.join(ROOT, 'assets', 'img', file));
  const chunk = buf.toString('ascii', 12, 16);
  if (chunk === 'VP8 ') return { width: buf.readUInt16LE(26) & 0x3fff, height: buf.readUInt16LE(28) & 0x3fff };
  if (chunk === 'VP8L') {
    const bits = buf.readUInt32LE(21);
    return { width: (bits & 0x3fff) + 1, height: ((bits >> 14) & 0x3fff) + 1 };
  }
  if (chunk === 'VP8X') return { width: buf.readUIntLE(24, 3) + 1, height: buf.readUIntLE(27, 3) + 1 };
  return { width: 1536, height: 1024 };
}

// Everything the section renderers in scripts/render-*.js need to know
// about the site, without reaching into this file's globals.
function createRenderContext(contentByRoute) {
  return {
    assetBase: ASSET_BASE,
    areasServed: config.business.areasServed,
    pricing: pricingConfig,
    imageSize,
    routeUrl(id, locale) {
      const route = getRoute(id);
      return route ? absoluteUrl(route, locale) : null;
    },
    contentFor(id, locale) {
      return contentByRoute[id] ? contentByRoute[id][locale].content : null;
    }
  };
}

// --- site nav, header, footer ----------------------------------------------

// The "Services" nav dropdown groups every situation/service page into two
// sections instead of one long flat list: bundled situational offerings
// ("Full Services") vs. single atomic services ("Individual Services").
const FULL_SERVICE_ROUTE_IDS = [
  'services/pre-sale',
  'services/post-sale',
  'vacant-home',
  'inherited-property',
  'snowbird-home-care'
];

const INDIVIDUAL_SERVICE_ROUTE_IDS = ['services/cleaning', 'services/painting', 'services/repairs', 'services/gardening'];

// Prefers a page's short `navLabel` (added for pages whose `kicker` is a
// full descriptive sentence, unsuitable for a menu item) and falls back to
// `kicker`, which is already nav-length for the original service pages.
function navLabelFor(pageContent) {
  return pageContent.navLabel || pageContent.kicker;
}

function renderNavSubmenuItems(routeIds, locale, contentByRoute) {
  return routeIds
    .map((id) => {
      const label = navLabelFor(contentByRoute[id][locale].content);
      const href = absoluteUrl(getRoute(id), locale);
      return `              <li><a href="${href}">${label}</a></li>`;
    })
    .join('\n');
}

function renderAreaNavSubmenuItems(locale) {
  return config.business.areasServed
    .map((area) => {
      const slug = area.toLowerCase().replace(/\s+/g, '-');
      const route = getRoute(`areas/${slug}`);
      const href = route ? absoluteUrl(route, locale) : '#';
      return `              <li><a href="${href}">${area}</a></li>`;
    })
    .join('\n');
}

// Link to the same page in the other locale. Rendered both inside the site
// nav (desktop and the collapsed mobile menu list) and standalone next to
// the menu button (mobile only, always visible — see .mobile-header-actions
// in assets/css/main.css) so switching language on mobile doesn't require
// opening the menu first.
function renderLangSwitchLink(locale, common, route, extraClass) {
  const otherLocale = config.locales.find((l) => l !== locale);
  const href = absoluteUrl(route, otherLocale);
  const classes = ['nav-lang-switch', extraClass].filter(Boolean).join(' ');
  return `<a class="${classes}" href="${href}" hreflang="${otherLocale}" lang="${otherLocale}" aria-label="${common.nav.languageSwitchAriaLabel}">${common.nav.languageSwitchLabel}</a>`;
}

// The full primary nav, shared by every template. "Services" and "Areas"
// expand into submenus listing every service/area page — see
// .nav-submenu-toggle in assets/js/main.js for how those open on click/tap.
function renderSiteNav(locale, common, contentByRoute, route) {
  const homeUrl = absoluteUrl(getRoute('home'), locale);
  const areasHubHref = absoluteUrl(getRoute('areas'), locale);
  const quoteHref = absoluteUrl(getRoute('quote-calculator'), locale);
  const quoteCurrent = route.id === 'quote-calculator' ? ' aria-current="page"' : '';

  return `      <ul class="site-nav" id="site-nav">
        <li class="nav-item nav-item--has-submenu">
          <button type="button" class="nav-submenu-toggle nav-submenu-toggle--label" aria-expanded="false" aria-controls="nav-submenu-services">
            ${common.nav.services}
            <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 9l6 6 6-6"/></svg>
          </button>
          <ul class="nav-submenu" id="nav-submenu-services">
            <li class="nav-submenu-heading">${common.nav.fullServices}</li>
${renderNavSubmenuItems(FULL_SERVICE_ROUTE_IDS, locale, contentByRoute)}
            <li class="nav-submenu-heading">${common.nav.individualServices}</li>
${renderNavSubmenuItems(INDIVIDUAL_SERVICE_ROUTE_IDS, locale, contentByRoute)}
          </ul>
        </li>
        <li class="nav-item nav-item--has-submenu">
          <a href="${areasHubHref}">${common.nav.areas}</a>
          <button type="button" class="nav-submenu-toggle" aria-expanded="false" aria-controls="nav-submenu-areas" aria-label="${common.nav.submenuToggle}">
            <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 9l6 6 6-6"/></svg>
          </button>
          <ul class="nav-submenu" id="nav-submenu-areas">
${renderAreaNavSubmenuItems(locale)}
          </ul>
        </li>
        <li><a href="${homeUrl}#contact">${common.nav.contact}</a></li>
        <li>${renderLangSwitchLink(locale, common, route)}</li>
        <li><a class="nav-cta" href="${quoteHref}"${quoteCurrent}>${common.nav.quote}</a></li>
      </ul>`;
}

function renderSiteHeader(locale, common, contentByRoute, route) {
  return render(readTemplate('partials/header'), {
    homeUrl: absoluteUrl(getRoute('home'), locale),
    assetBase: ASSET_BASE,
    mobileLangSwitchHtml: renderLangSwitchLink(locale, common, route, 'mobile-lang-switch'),
    openMenuLabel: common.nav.openMenu,
    primaryNavLabel: common.nav.primary,
    siteNavHtml: renderSiteNav(locale, common, contentByRoute, route)
  });
}

function renderSiteFooter(locale, common, whatsappHref) {
  return render(readTemplate('partials/footer'), {
    homeUrl: absoluteUrl(getRoute('home'), locale),
    assetBase: ASSET_BASE,
    footerCopyright: common.footer.copyright,
    footerWhatsappLabel: common.footer.whatsappLabel,
    whatsappHref,
    whatsappIcon: WHATSAPP_ICON
  });
}

// --- quote calculator -------------------------------------------------------

function fillPlaceholders(template, values) {
  return template.replace(/\{(\w+)\}/g, (match, key) => (key in values ? values[key] : match));
}

function formatUsd(amount) {
  const cents = Number.isInteger(amount) ? 0 : 2;
  return amount.toLocaleString('en-US', { style: 'currency', currency: 'USD', minimumFractionDigits: cents, maximumFractionDigits: cents });
}

// Every item the page offers must have a matching entry in
// pricing.config.js (a null price is fine; a missing key is a typo).
function assertPricingKeys(form) {
  const checks = [
    ['cleaningTypes', form.cleaningTypes.map((t) => t.value)],
    ['rooms', form.rooms.map((r) => r.id)],
    ['extras', form.extras.map((e) => e.id)],
    ['travelFee', form.areaOptions.map((a) => a.value)]
  ];
  for (const [section, ids] of checks) {
    for (const id of ids) {
      if (!pricingConfig[section] || !(id in pricingConfig[section])) {
        throw new Error(`quote-calculator content uses "${id}" but pricing.config.js has no ${section}.${id}`);
      }
    }
  }
}

// Each type is a real radio input inside a card; the card's checked state
// is styled with :has(:checked) in assets/css/calculator.css.
function renderCleaningTypes(form) {
  return form.cleaningTypes
    .map((type, i) => {
      const price = pricingConfig.cleaningTypes[type.value].basePrice;
      const from = price == null ? '' : `<span class="qc-type-price">${fillPlaceholders(form.fromLabel, { price: formatUsd(price) })}</span>`;
      return [
        '            <label class="qc-type">',
        `              <input type="radio" name="type" value="${type.value}"${i === 0 ? ' checked' : ''}>`,
        '              <span class="qc-type-body">',
        `                <span class="qc-type-top"><span class="qc-type-name">${type.label}</span><span class="qc-type-dot" aria-hidden="true"></span></span>`,
        `                <span class="qc-type-desc">${type.description}</span>`,
        `                ${from}`,
        '              </span>',
        '            </label>'
      ].join('\n');
    })
    .join('\n');
}

function renderStepperRow(id, label, rule, form) {
  const each = rule.price == null ? '' : `<small>${fillPlaceholders(form.eachLabel, { price: formatUsd(rule.price) })}</small>`;
  const max = rule.max == null ? 20 : rule.max;
  return [
    '            <div class="qc-row">',
    `              <label class="qc-row-label" for="qc-${id}">${label} ${each}</label>`,
    '              <div class="qc-stepper">',
    `                <button type="button" data-step="-1" data-target="qc-${id}" aria-label="${fillPlaceholders(form.decreaseLabel, { item: label })}">&minus;</button>`,
    `                <input type="number" id="qc-${id}" name="${id}" min="0" max="${max}" value="${rule.default || 0}" inputmode="numeric">`,
    `                <button type="button" data-step="1" data-target="qc-${id}" aria-label="${fillPlaceholders(form.increaseLabel, { item: label })}">+</button>`,
    '              </div>',
    '            </div>'
  ].join('\n');
}

function renderToggleRow(id, label, rule) {
  const price = rule.price == null ? '' : `<small>+${formatUsd(rule.price)}</small>`;
  return [
    '            <label class="qc-row qc-toggle">',
    `              <span class="qc-row-label">${label} ${price}</span>`,
    `              <input class="qc-switch" type="checkbox" name="${id}" value="1">`,
    '            </label>'
  ].join('\n');
}

function renderRooms(form) {
  return form.rooms.map((room) => renderStepperRow(room.id, room.label, pricingConfig.rooms[room.id], form)).join('\n');
}

function renderExtras(form) {
  return form.extras
    .map((extra) => {
      const rule = pricingConfig.extras[extra.id];
      return rule.kind === 'toggle'
        ? renderToggleRow(extra.id, extra.label, rule)
        : renderStepperRow(extra.id, extra.label, rule, form);
    })
    .join('\n');
}

function renderAreaChips(form) {
  return form.areaOptions
    .map(
      (area, i) =>
        `            <label class="qc-chip"><input type="radio" name="area" value="${area.value}"${i === 0 ? ' checked' : ''}><span>${area.label}</span></label>`
    )
    .join('\n');
}

function writePricingData() {
  const js = `window.SPARKLING_PRICING = ${JSON.stringify(pricingConfig)};\n`;
  const outDir = path.join(DIST, 'assets', 'js');
  fs.mkdirSync(outDir, { recursive: true });
  fs.writeFileSync(path.join(outDir, 'pricing-data.js'), js);
}

// --- shared partials -------------------------------------------------------

function renderHreflangLinks(route) {
  const lines = config.locales.map(
    (locale) => `  <link rel="alternate" hreflang="${locale}" href="${absoluteUrl(route, locale)}">`
  );
  lines.push(`  <link rel="alternate" hreflang="x-default" href="${absoluteUrl(route, config.defaultLocale)}">`);
  return lines.join('\n');
}

function renderLocalBusinessSchema(areasServed) {
  const jsonLd = buildLocalBusinessJsonLd({
    business: config.business,
    siteUrl: `${SITE_ROOT}/`,
    logoUrl: LOGO_URL,
    imageUrl: SHARE_IMAGE_URL,
    areasServed,
    googleProfileUrl: config.googleReviews.profileUrl
  });

  return render(readTemplate('partials/local-business-schema'), { jsonLd: JSON.stringify(jsonLd, null, 2).replace(/</g, '\\u003c') });
}

function renderReviews(common) {
  const { profileUrl, writeReviewUrl, widgetEmbedHtml } = config.googleReviews;

  let body;
  let sectionAttrs = '';
  if (widgetEmbedHtml) {
    const widget = splitWidgetEmbed(widgetEmbedHtml);
    if (widget.scriptSrc) sectionAttrs = ` data-widget-script="${widget.scriptSrc}"`;
    body = `    <div class="reviews-widget">${widget.markup}</div>\n${renderReviewActions(common.reviews, { profileUrl, writeReviewUrl })}`;
  } else if (profileUrl) {
    body = `    <p>${common.reviews.placeholderBody}</p>\n${renderReviewActions(common.reviews, { profileUrl, writeReviewUrl })}`;
  } else {
    body = renderSampleReviews(common.reviews);
  }

  return render(readTemplate('partials/reviews'), { heading: common.reviews.heading, sectionAttrs, body });
}

// Pulls the one https <script src> out of a widget embed snippet so the
// browser can load it lazily instead of on every page load. Anything else in
// the snippet stays as markup.
function splitWidgetEmbed(embedHtml) {
  const scriptTag = /<script\b[^>]*\bsrc="(https:\/\/[^"]+)"[^>]*>\s*<\/script>/i;
  const match = embedHtml.match(scriptTag);
  if (!match) return { markup: embedHtml, scriptSrc: null };
  return { markup: embedHtml.replace(scriptTag, ''), scriptSrc: match[1] };
}

// "Leave a review" opens Google's review form; "See all reviews" opens the
// profile. Each button only renders when its URL is configured.
function renderReviewActions(reviews, { profileUrl, writeReviewUrl }) {
  const buttons = [];
  if (writeReviewUrl) {
    buttons.push(`<a class="btn btn-pink" href="${writeReviewUrl}" target="_blank" rel="noopener">${reviews.writeReviewLabel}</a>`);
  }
  if (profileUrl) {
    buttons.push(`<a class="btn btn-line" href="${profileUrl}" target="_blank" rel="noopener">${reviews.linkLabel}</a>`);
  }
  if (!buttons.length) return '';
  return `    <div class="reviews-actions">\n      ${buttons.join('\n      ')}\n    </div>`;
}

// Dummy review cards shown until a real Google profile/widget is configured
// in site.config.js (see renderReviews above). Content lives in
// common.reviews.sample in content/<locale>/common.json.
const REVIEW_ACCENTS = ['pink', 'blue', 'gold', 'green'];

function reviewInitials(name) {
  return name
    .split(' ')
    .filter(Boolean)
    .map((part) => part[0].toUpperCase())
    .join('')
    .slice(0, 2);
}

function renderSampleReviews(reviews) {
  const cards = reviews.sample
    .map((review, i) => {
      const accent = REVIEW_ACCENTS[i % REVIEW_ACCENTS.length];
      return `      <article class="review-card">
        <div class="review-header">
          <div class="review-avatar accent-${accent}" aria-hidden="true">${reviewInitials(review.name)}</div>
          <div>
            <p class="review-author">${review.name}</p>
            <div class="review-stars" aria-hidden="true">${'★'.repeat(review.rating)}</div>
          </div>
        </div>
        <p class="review-quote">&ldquo;${review.quote}&rdquo;</p>
      </article>`;
    })
    .join('\n');

  return `    <span class="reviews-example-badge">${reviews.exampleLabel}</span>
    <div class="reviews-scroll">
${cards}
    </div>`;
}

function renderRelatedLinks(content, locale, common, ctx) {
  const relatedIds = Array.isArray(content.relatedPages) ? content.relatedPages : [];
  if (relatedIds.length === 0) return '';
  return render(readTemplate('partials/related-links'), {
    heading: common.relatedHeading,
    items: page.renderRelatedCards(relatedIds, locale, ctx)
  });
}

// --- page values ----------------------------------------------------------

function assertHeroTheme(content) {
  if (content.heroVideo && !THEMES.includes(content.theme)) {
    throw new Error(`page with heroVideo needs a "theme" (one of ${THEMES.join(', ')}), got "${content.theme}"`);
  }
}

function buildHomeValues(locale, content, common, whatsappHref, ctx) {
  const quoteCalculatorUrl = ctx.routeUrl('quote-calculator', locale);
  const { results, vacantBand, services, closing } = content;

  return {
    assetBase: ASSET_BASE,
    kicker: content.kicker,
    h1Html: splitWords(content.h1, 450),
    heroBody: content.heroBody,
    tagline: content.tagline,
    heroBackgroundHtml: page.renderHeroBackground(content, ASSET_BASE),
    logoStageHtml: logoStage(ASSET_BASE, common.logoAlt, 'logo-stage--hero'),
    motionToggleHtml: page.renderMotionToggle(common),
    tickerHtml: home.renderTicker(services.items, config.business.areasServed),
    ctaPrimaryLabel: content.ctaPrimaryLabel,
    quoteCalculatorUrl,
    whatsappLabel: content.whatsappLabel,
    whatsappHref,
    whatsappIcon: WHATSAPP_ICON,

    servicesHeading: services.heading,
    servicesBody: services.body,
    serviceCardsHtml: home.renderServiceCards(services.items, locale, ctx),
    servicesSecondaryNote: services.secondaryNote,

    pathsHeading: content.pathsHeading,
    pathsHtml: home.renderPaths(content.paths, locale, ctx),

    vacantHeading: vacantBand.heading,
    vacantBody: vacantBand.body,
    billHeading: vacantBand.billHeading,
    billItemsHtml: home.renderCostList(vacantBand.billItems),
    billCtaLabel: vacantBand.ctaLabel,
    billCtaHref: quoteCalculatorUrl,

    resultsMediaHtml: home.renderResultsMedia(results, ctx),
    resultsHeading: results.heading,
    resultsBody: results.body,
    resultsBeforeLabel: results.beforeLabel,
    resultsBeforePrice: results.beforePrice,
    resultsFigureHtml: home.renderResultsFigure(results),
    resultsAfterLabel: results.afterLabel,
    resultsAfterDelta: results.afterDelta,
    resultsNote: results.note,

    howHeading: content.how.heading,
    howStepsHtml: home.renderHowSteps(content.how.steps),

    reviewsHtml: renderReviews(common),
    areasSectionHtml: page.renderAreasSection(content.areasSection.heading, locale, ctx),

    closingHeading: closing.heading,
    closingMediaHtml: home.renderClosingMedia(closing, ctx)
  };
}

// Pages with a hero video get the dark full-bleed hero; the rest (areas)
// get the light sky hero with the animated logo beside the copy.
function buildInteriorValues(locale, content, common, whatsappHref, ctx) {
  assertHeroTheme(content);
  const hasVideo = Boolean(content.heroVideo);
  const homeUrl = absoluteUrl(getRoute('home'), locale);
  const crumbLabel = content.navLabel || content.kicker || content.title.split(' | ')[0];
  const heroBrandHtml = hasVideo
    ? ''
    : `      <div class="hero-brand">\n${logoStage(ASSET_BASE, common.logoAlt, 'logo-stage--side')}\n      </div>`;

  return {
    assetBase: ASSET_BASE,
    accent: content.theme ? accentFor(content.theme) : 'blue',
    heroClass: hasVideo ? 'hero--video' : 'hero--light',
    heroBackgroundHtml: page.renderHeroBackground(content, ASSET_BASE),
    heroBrandHtml,
    motionToggleHtml: page.renderMotionToggle(common),
    breadcrumbHtml: page.renderBreadcrumb(homeUrl, common, crumbLabel),
    kicker: content.kicker || '',
    h1Html: splitWords(content.h1, 500),
    intro: content.intro,
    heroCtasHtml: page.renderHeroCtas(content, common, whatsappHref, locale, ctx, hasVideo),

    sectionsHtml: page.renderSections(content.sections || []),
    evidenceHtml: page.renderEvidence(content.evidence, common, ctx),
    serviceCtaHtml: page.renderServiceCta(content, common, whatsappHref, locale, ctx),
    areasListHtml: content.areasSection ? page.renderAreasSection(content.areasSection.heading, locale, ctx) : '',
    reviewsHtml: content.showReviews ? renderReviews(common) : ''
  };
}

function buildCalculatorValues(locale, content, common, whatsappHref) {
  const { form, result } = content;
  assertPricingKeys(form);

  const i18n = {
    cleaningTypes: form.cleaningTypes,
    rooms: form.rooms,
    extras: form.extras,
    areaOptions: form.areaOptions,
    result,
    whatsappMessageEstimate: content.whatsappMessageEstimate,
    whatsappMessageCustom: content.whatsappMessageCustom,
    whatsappNumber: config.business.whatsapp
  };

  const homeUrl = absoluteUrl(getRoute('home'), locale);
  return {
    assetBase: ASSET_BASE,
    breadcrumbHtml: page.renderBreadcrumb(homeUrl, common, common.nav.quote),
    kicker: content.kicker || '',
    h1Html: splitWords(content.h1, 500),
    intro: content.intro,
    logoStageHtml: logoStage(ASSET_BASE, common.logoAlt, 'logo-stage--side'),
    motionToggleHtml: page.renderMotionToggle(common),
    whatsappHref,

    typeLegend: form.typeLegend,
    cleaningTypesHtml: renderCleaningTypes(form),
    roomsLegend: form.roomsLegend,
    roomsHtml: renderRooms(form),
    extrasLegend: form.extrasLegend,
    extrasHtml: renderExtras(form),
    areaLegend: form.areaLegend,
    areaOptionsHtml: renderAreaChips(form),
    otherServicesNote: form.otherServicesNote,
    otherServicesLink: form.otherServicesLink,

    resultHeading: result.heading,
    mobileBarLabel: result.mobileBarLabel,
    mobileBarLink: result.mobileBarLink,
    noscriptText: result.noscript,

    calculatorI18nJson: JSON.stringify(i18n).replace(/</g, '\\u003c')
  };
}

function stylesheetLink(templateName) {
  return `  <link rel="stylesheet" href="${ASSET_BASE}/assets/css/${PAGE_STYLESHEETS[templateName]}.css">`;
}

function buildPage(route, locale, contentByRoute, commonByLocale, ctx) {
  const { content } = contentByRoute[route.id][locale];
  const common = commonByLocale[locale];
  const templateName = route.template || 'page';
  const whatsappHref = `${config.business.whatsapp}?text=${encodeURIComponent(content.whatsappMessage)}`;

  let pageValues;
  if (templateName === 'home') {
    pageValues = buildHomeValues(locale, content, common, whatsappHref, ctx);
  } else if (templateName === 'calculator') {
    pageValues = buildCalculatorValues(locale, content, common, whatsappHref);
  } else {
    pageValues = buildInteriorValues(locale, content, common, whatsappHref, ctx);
  }

  const pageHtml = render(readTemplate(templateName), {
    ...pageValues,
    relatedLinks: renderRelatedLinks(content, locale, common, ctx),
    siteHeaderHtml: renderSiteHeader(locale, common, contentByRoute, route),
    siteFooterHtml: renderSiteFooter(locale, common, whatsappHref)
  });

  const canonicalUrl = absoluteUrl(route, locale);
  const finalHtml = render(readTemplate('layout'), {
    locale,
    title: content.title,
    metaDescription: content.metaDescription,
    headLinks: `  <link rel="canonical" href="${canonicalUrl}">\n${renderHreflangLinks(route)}`,
    socialMeta: renderSocialMeta({
      locale,
      otherLocales: config.locales.filter((l) => l !== locale),
      siteName: config.business.name,
      title: content.title,
      description: content.metaDescription,
      url: canonicalUrl,
      imageUrl: SHARE_IMAGE_URL,
      imageAlt: common.shareImageAlt
    }),
    assetBase: ASSET_BASE,
    pageStylesheet: stylesheetLink(templateName),
    localBusinessSchema: renderLocalBusinessSchema(content.areaServed || config.business.areasServed),
    content: pageHtml
  });

  const outDir = path.join(DIST, ...routeSegments(route, locale));
  fs.mkdirSync(outDir, { recursive: true });
  fs.writeFileSync(path.join(outDir, 'index.html'), finalHtml);

  return canonicalUrl;
}

// GitHub Pages serves dist/404.html for any unknown path, in either locale,
// so the page is bilingual: default-locale chrome with both messages in the
// body. Kept out of the sitemap and marked noindex.
function renderNotFoundMessages(commonByLocale, homeRoute) {
  return config.locales
    .map((l) => {
      const { heading, body, homeLabel } = commonByLocale[l].notFound;
      const isDefault = l === config.defaultLocale;
      const tag = isDefault ? 'h1' : 'h2';
      return `    <div class="not-found-message${isDefault ? '' : ' not-found-message--alt'} reveal-up" style="--d:${isDefault ? 600 : 1000}ms" lang="${l}">
      <${tag}>${heading}</${tag}>
      <p>${body}</p>
      <a class="btn ${isDefault ? 'btn-pink' : 'btn-glass'}" href="${absoluteUrl(homeRoute, l)}">${homeLabel}</a>
    </div>`;
    })
    .join('\n');
}

function renderNotFoundLinks(locale, common, contentByRoute) {
  const services = INDIVIDUAL_SERVICE_ROUTE_IDS.map((id) => {
    const content = contentByRoute[id][locale].content;
    return { href: absoluteUrl(getRoute(id), locale), label: navLabelFor(content), accent: accentFor(content.theme) };
  });
  const quote = { href: absoluteUrl(getRoute('quote-calculator'), locale), label: common.nav.quote, accent: 'white' };
  return [...services, quote]
    .map(({ href, label, accent }) => `      <li><a href="${href}"><span class="accent-dot accent-${accent}" aria-hidden="true"></span>${label}</a></li>`)
    .join('\n');
}

function buildNotFoundPage(contentByRoute, commonByLocale) {
  const locale = config.defaultLocale;
  const common = commonByLocale[locale];
  const homeRoute = getRoute('home');

  const pageHtml = render(readTemplate('404'), {
    assetBase: ASSET_BASE,
    siteHeaderHtml: renderSiteHeader(locale, common, contentByRoute, homeRoute),
    siteFooterHtml: renderSiteFooter(locale, common, config.business.whatsapp),
    logoStageHtml: logoStage(ASSET_BASE, common.logoAlt, 'logo-stage--404'),
    messagesHtml: renderNotFoundMessages(commonByLocale, homeRoute),
    linksHtml: renderNotFoundLinks(locale, common, contentByRoute),
    motionToggleHtml: page.renderMotionToggle(common)
  });

  const finalHtml = render(readTemplate('layout'), {
    locale,
    title: common.notFound.title,
    metaDescription: common.notFound.body,
    headLinks: '  <meta name="robots" content="noindex">',
    socialMeta: '',
    assetBase: ASSET_BASE,
    pageStylesheet: stylesheetLink('404'),
    localBusinessSchema: '',
    content: pageHtml
  });

  fs.writeFileSync(path.join(DIST, '404.html'), finalHtml);
}

// --- sitemap / robots -----------------------------------------------------

function writeSitemap(urls) {
  const body = urls.map((url) => `  <url><loc>${url}</loc></url>`).join('\n');
  const xml = `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${body}\n</urlset>\n`;
  fs.writeFileSync(path.join(DIST, 'sitemap.xml'), xml);
}

function writeRobots() {
  const sitemapUrl = `${BASE_URL.replace(/\/$/, '')}/sitemap.xml`;
  const robots = `User-agent: *\nAllow: /\n\nSitemap: ${sitemapUrl}\n`;
  fs.writeFileSync(path.join(DIST, 'robots.txt'), robots);
}

// --- main -------------------------------------------------------------------

function build() {
  fs.rmSync(DIST, { recursive: true, force: true });
  fs.mkdirSync(DIST, { recursive: true });

  const { contentByRoute, pagesForValidation } = loadAllContent();
  const commonByLocale = loadCommonContent();
  validateContent(pagesForValidation);

  for (const warning of collectAltTextWarnings(pagesForValidation)) {
    console.warn(`Warning: ${warning}`);
  }

  const ctx = createRenderContext(contentByRoute);
  const urls = [];
  for (const route of config.routes) {
    for (const locale of config.locales) {
      try {
        urls.push(buildPage(route, locale, contentByRoute, commonByLocale, ctx));
      } catch (err) {
        const { file } = contentByRoute[route.id][locale];
        throw new Error(`Error building route "${route.id}" [${locale}] (${file}): ${err.message}`);
      }
    }
  }

  buildNotFoundPage(contentByRoute, commonByLocale);
  writeSitemap(urls);
  writeRobots();

  const assetsDir = path.join(ROOT, 'assets');
  if (fs.existsSync(assetsDir)) {
    copyDir(assetsDir, path.join(DIST, 'assets'));
  }

  writePricingData();

  console.log(`Build complete: ${urls.length} page(s) across ${config.locales.length} locale(s).`);
}

try {
  build();
} catch (err) {
  console.error(`Build failed: ${err.message}`);
  process.exit(1);
}
