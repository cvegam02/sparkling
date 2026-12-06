(function () {
  'use strict';

  // Hero background videos autoplay (HTML attribute) so they work without
  // JS. For anyone who has asked for less motion, stop them on their first
  // frame instead.
  var reduceMotion = window.matchMedia &&
    window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  if (!reduceMotion) return;

  document.querySelectorAll('.hero-video, .evidence-video').forEach(function (video) {
    video.removeAttribute('autoplay');
    video.pause();

    // A paused, non-looping video never fires "ended", so anything waiting
    // on that event (see the data-reveal-on-end handler below) needs to
    // show up front instead of staying hidden forever.
    var revealId = video.getAttribute('data-reveal-on-end');
    var target = revealId && document.getElementById(revealId);
    if (target) target.classList.add('is-visible');
  });
})();

(function () {
  'use strict';

  // A non-looping hero video can name an element to reveal once playback
  // finishes. See renderHeroBackground in scripts/render-page.js for the
  // data-reveal-on-end attribute this reads.
  document.querySelectorAll('video[data-reveal-on-end]').forEach(function (video) {
    var target = document.getElementById(video.getAttribute('data-reveal-on-end'));
    if (!target) return;
    video.addEventListener('ended', function () {
      target.classList.add('is-visible');
    });
  });
})();

(function () {
  'use strict';

  var toggle = document.querySelector('.nav-toggle');
  var nav = document.getElementById('site-nav');
  if (!toggle || !nav) return;

  function closeMenu() {
    nav.classList.remove('is-open');
    toggle.setAttribute('aria-expanded', 'false');
  }

  toggle.addEventListener('click', function () {
    var isOpen = nav.classList.toggle('is-open');
    toggle.setAttribute('aria-expanded', String(isOpen));
  });

  nav.addEventListener('click', function (event) {
    if (event.target.tagName === 'A') closeMenu();
  });

  document.addEventListener('keydown', function (event) {
    if (event.key === 'Escape') closeMenu();
  });
})();

(function () {
  'use strict';

  // "Services" and "Areas" each carry a caret button that expands a
  // submenu of their sub-pages. Desktop also reveals it on hover/focus
  // (pure CSS), but touch has no hover, so the click handling here is
  // what mobile relies on.
  var toggles = document.querySelectorAll('.nav-submenu-toggle');
  if (!toggles.length) return;

  function closeSubmenu(toggle) {
    toggle.closest('.nav-item--has-submenu').classList.remove('is-open');
    toggle.setAttribute('aria-expanded', 'false');
  }

  Array.prototype.forEach.call(toggles, function (toggle) {
    toggle.addEventListener('click', function () {
      var item = toggle.closest('.nav-item--has-submenu');
      var isOpen = item.classList.toggle('is-open');
      toggle.setAttribute('aria-expanded', String(isOpen));

      Array.prototype.forEach.call(toggles, function (other) {
        if (other !== toggle) closeSubmenu(other);
      });
    });
  });

  document.addEventListener('click', function (event) {
    Array.prototype.forEach.call(toggles, function (toggle) {
      var item = toggle.closest('.nav-item--has-submenu');
      if (!item.contains(event.target)) closeSubmenu(toggle);
    });
  });

  document.addEventListener('keydown', function (event) {
    if (event.key !== 'Escape') return;
    Array.prototype.forEach.call(toggles, closeSubmenu);
  });
})();

(function () {
  'use strict';

  var trigger = document.querySelector('[data-lightbox-trigger]');
  var dialog = document.querySelector('.lightbox');
  var closeBtn = dialog && dialog.querySelector('[data-lightbox-close]');
  if (!trigger || !dialog || !closeBtn) return;

  trigger.addEventListener('click', function () {
    dialog.showModal();
  });

  closeBtn.addEventListener('click', function () {
    dialog.close();
  });

  // Click on the ::backdrop still bubbles to the dialog, so tell it apart
  // from a click inside the dialog's own box by comparing coordinates.
  dialog.addEventListener('click', function (event) {
    var box = dialog.getBoundingClientRect();
    var clickedOutside = event.clientX < box.left || event.clientX > box.right ||
      event.clientY < box.top || event.clientY > box.bottom;
    if (clickedOutside) dialog.close();
  });
})();

// Shared by the video helpers below: play() returns a promise that rejects
// when the browser blocks playback; that just means the poster stays up.
function playQuietly(video) {
  var result = video.play();
  if (result && typeof result.catch === 'function') {
    result.catch(function () { /* autoplay blocked: poster stays visible */ });
  }
}

(function () {
  'use strict';

  // Pause/play button for each [data-motion-scope] (WCAG 2.2.2): freezes
  // every CSS animation inside it and its looping background videos.
  document.querySelectorAll('[data-motion-toggle]').forEach(function (button) {
    var scope = button.closest('[data-motion-scope]');
    var label = button.querySelector('span');
    if (!scope) return;

    button.addEventListener('click', function () {
      var paused = button.getAttribute('aria-pressed') !== 'true';
      button.setAttribute('aria-pressed', String(paused));
      scope.classList.toggle('is-paused', paused);
      if (label) {
        label.textContent = button.getAttribute(paused ? 'data-label-play' : 'data-label-pause');
      }
      scope.querySelectorAll('.hero-video, .closing-video').forEach(function (video) {
        if (paused) video.pause();
        else playQuietly(video);
      });
    });
  });
})();

(function () {
  'use strict';

  var reduceMotion = window.matchMedia &&
    window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  if (reduceMotion) return;

  var canHover = window.matchMedia && window.matchMedia('(hover: hover)').matches;
  var hasObserver = 'IntersectionObserver' in window;

  // Service cards: the clip plays while a pointer or keyboard focus is on
  // the card. Touch screens have no hover, so there it plays while the card
  // is on screen instead.
  document.querySelectorAll('[data-hover-video]').forEach(function (card) {
    var video = card.querySelector('.media-card-video');
    if (!video) return;

    function start() {
      card.classList.add('is-playing');
      playQuietly(video);
    }

    function stop() {
      card.classList.remove('is-playing');
      video.pause();
    }

    if (canHover) {
      card.addEventListener('pointerenter', start);
      card.addEventListener('pointerleave', stop);
      card.addEventListener('focusin', start);
      card.addEventListener('focusout', stop);
      return;
    }

    if (!hasObserver) return;
    new IntersectionObserver(function (entries) {
      if (entries[0].isIntersecting) start();
      else stop();
    }, { threshold: 0.6 }).observe(card);
  });

  // Ambient clips further down the page only play while on screen, and
  // stay put once someone has paused them with the motion toggle.
  if (!hasObserver) return;
  document.querySelectorAll('video[data-autoplay-visible]').forEach(function (video) {
    new IntersectionObserver(function (entries) {
      var userPaused = video.closest('.is-paused');
      if (entries[0].isIntersecting && !userPaused) playQuietly(video);
      else video.pause();
    }, { threshold: 0.25 }).observe(video);
  });
})();

(function () {
  'use strict';

  // Browsers that support `animation-timeline: view()` already get the
  // scroll-linked reveal straight from CSS. This is only for engines that
  // don't (Firefox, at the time of writing) — everyone else's content
  // starts fully visible and stays that way if this script never runs.
  var reduceMotion = window.matchMedia &&
    window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  if (reduceMotion) return;

  var hasNativeSupport = window.CSS && CSS.supports &&
    CSS.supports('animation-timeline: view()');
  if (hasNativeSupport) return;

  if (!('IntersectionObserver' in window)) return;

  var targets = document.querySelectorAll('.lift, .wipe');
  if (!targets.length) return;

  var observer = new IntersectionObserver(function (entries) {
    entries.forEach(function (entry) {
      if (!entry.isIntersecting) return;
      entry.target.classList.add('is-visible');
      observer.unobserve(entry.target);
    });
  }, { threshold: 0.15 });

  Array.prototype.forEach.call(targets, function (target) {
    target.classList.add('reveal-pending');
    observer.observe(target);
  });
})();

(function () {
  'use strict';

  // Third-party reviews widget (see googleReviews in site.config.js). The
  // build strips its <script> from the page and records the URL on the
  // section; load it only once the section is about to scroll into view so it
  // never competes with the hero for bandwidth.
  var section = document.querySelector('.reviews-section[data-widget-script]');
  if (!section) return;

  var src = section.getAttribute('data-widget-script');
  var loaded = false;

  function loadWidget() {
    if (loaded) return;
    loaded = true;
    var script = document.createElement('script');
    script.src = src;
    script.async = true;
    script.charset = 'UTF-8';
    document.body.appendChild(script);
  }

  if (!('IntersectionObserver' in window)) {
    loadWidget();
    return;
  }

  var observer = new IntersectionObserver(function (entries) {
    if (!entries.some(function (entry) { return entry.isIntersecting; })) return;
    observer.disconnect();
    loadWidget();
  }, { rootMargin: '400px 0px' });
  observer.observe(section);
})();
