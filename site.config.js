'use strict';

// Single source of truth for site-wide config: locales, routes, and business
// data used to build hreflang pairs, sitemap URLs, and LocalBusiness schema.

module.exports = {
  baseUrl: 'https://rosasparkling.com',

  defaultLocale: 'en',
  locales: ['en', 'es'],

  business: {
    name: "Rosa's Sparkling Clean & Management",
    // Registered legal entity name. Used in the footer copyright and as
    // schema.org `legalName`; the brand `name` above stays as-is in headers/titles.
    legalName: "Rosa's Sparkling Clean & Management LLC",
    // E.164-style for schema.org `telephone`; the same number is the
    // WhatsApp line (wa.me takes digits only, country code first).
    phone: '+1-813-834-1680',
    whatsapp: 'https://wa.me/18138341680',
    areasServed: ['Ocala', 'Tampa', 'Spring Hill']
  },

  // Reviews section (home page + area pages). Priority:
  //   1. `widgetEmbedHtml` set -> real reviews via the Featurable widget
  //      (reads the Google Business Profile live in the visitor's browser,
  //      so new reviews show up with no rebuild). Its <script> tag is pulled
  //      out of the snippet and loaded lazily when the section nears the
  //      viewport (see assets/js/main.js).
  //   2. else `profileUrl` set -> a "See our reviews on Google" link.
  //   3. else -> clearly labelled example reviews.
  // Also:
  //   - `profileUrl` is added to the LocalBusiness schema as `sameAs`.
  //   - `writeReviewUrl` (the "Ask for reviews" link from Google Business
  //     Profile, https://g.page/r/XXXX/review) adds a "Leave a review"
  //     button that opens Google's review form. Hidden while null.
  googleReviews: {
    profileUrl: 'https://share.google/8lri5uy3QF1NSDAGu',
    writeReviewUrl: 'https://g.page/r/CVqI19DQSnVSEBM/review',
    widgetEmbedHtml:
      '<div id="featurable-9b23a8b6-3b8b-4081-a1c4-4ee588c049e5" data-featurable-async></div>' +
      '<script src="https://featurable.com/assets/bundle.js" defer charset="UTF-8"></script>'
  },

  // Each route is rendered once per locale, at the same `slug` for every
  // locale. `slug: ''` means the route lives at the root of its locale
  // (dist/index.html for the default locale, dist/es/index.html for es).
  // `template` picks which templates/<name>.html to render into; routes
  // without one default to the generic interior page template.
  routes: [
    { id: 'home', slug: '', template: 'home' },
    { id: 'quote-calculator', slug: 'quote-calculator', template: 'calculator' },
    { id: 'vacant-home', slug: 'vacant-home' },
    { id: 'inherited-property', slug: 'inherited-property' },
    { id: 'snowbird-home-care', slug: 'snowbird-home-care' },
    { id: 'services/pre-sale', slug: 'services/pre-sale' },
    { id: 'services/post-sale', slug: 'services/post-sale' },
    { id: 'services/cleaning', slug: 'services/cleaning' },
    { id: 'services/painting', slug: 'services/painting' },
    { id: 'services/repairs', slug: 'services/repairs' },
    { id: 'services/gardening', slug: 'services/gardening' },
    { id: 'areas', slug: 'areas' },
    { id: 'areas/ocala', slug: 'areas/ocala' },
    { id: 'areas/tampa', slug: 'areas/tampa' },
    { id: 'areas/spring-hill', slug: 'areas/spring-hill' }
  ]
};
