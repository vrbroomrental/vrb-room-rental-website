/* Shared behaviour for every page. Each block guards for elements that only
   exist on some pages, so one file can serve the whole site. */

var yr = document.getElementById('yr');
if (yr) yr.textContent = new Date().getFullYear();

/* menu */
var burger = document.getElementById('burger'), nav = document.getElementById('nav');
if (burger && nav) {
  var setNav = function (open) {
    nav.classList.toggle('open', open);
    burger.setAttribute('aria-expanded', open ? 'true' : 'false');
    burger.setAttribute('aria-label', open ? 'Close menu' : 'Open menu');
  };
  burger.addEventListener('click', function () { setNav(!nav.classList.contains('open')); });
  nav.querySelectorAll('a').forEach(function (a) { a.addEventListener('click', function () { setNav(false); }); });
  document.addEventListener('keydown', function (e) {
    if (e.key === 'Escape' && nav.classList.contains('open')) { setNav(false); burger.focus(); }
  });
}

/* map (contact page). The Google embed sets its own cookies, so its src is held
   in data-src and only applied once the visitor has agreed — or clicked "Show
   map" for this visit alone. The frame is revealed only on a real load, so a
   blocked iframe leaves the address placeholder visible instead of a blank box. */
var map = document.getElementById('map');
var frame = map && map.querySelector('iframe[data-src]');
if (frame) frame.addEventListener('load', function () { map.classList.add('ready'); });

function loadMap() {
  if (frame && !frame.src) frame.src = frame.dataset.src;
}

/* Google Analytics 4 — injected only after consent, never on page load, so a
   visitor who declines is never given an analytics cookie at all. */
var GA_ID = 'G-6CN6CZRSQD';
var gaLoaded = false;
function loadAnalytics() {
  if (gaLoaded) return;
  gaLoaded = true;
  var s = document.createElement('script');
  s.async = true;
  s.src = 'https://www.googletagmanager.com/gtag/js?id=' + GA_ID;
  document.head.appendChild(s);
  window.dataLayer = window.dataLayer || [];
  window.gtag = function () { window.dataLayer.push(arguments); };
  window.gtag('js', new Date());
  window.gtag('config', GA_ID, { anonymize_ip: true });
}


/* Cookie preferences. Nothing that sets a cookie runs on load — analytics and
   the Google map are both injected only after an explicit opt-in, per category.
   The stored value is versioned so the shape can change later without breaking. */
var CONSENT = 'vrb-consent';

function readConsent() {
  try {
    var raw = localStorage.getItem(CONSENT);
    if (!raw) return null;
    if (raw === 'accept') return { analytics: true, maps: true };   // pre-v1 values
    if (raw === 'decline') return { analytics: false, maps: false };
    var o = JSON.parse(raw);
    return { analytics: !!o.analytics, maps: !!o.maps };
  } catch (e) { return null; }
}
function writeConsent(c) {
  try { localStorage.setItem(CONSENT, JSON.stringify({ v: 1, analytics: c.analytics, maps: c.maps })); }
  catch (e) { /* private mode — choice simply will not persist */ }
}
function applyConsent(c) {
  if (c.maps) loadMap();
  if (c.analytics) loadAnalytics();
}

var cookie = document.getElementById('cookie');
var saved = readConsent();
if (saved) applyConsent(saved);

if (cookie) {
  var chosen = !!saved;
  var closeNotice = function () { cookie.classList.remove('show'); };
  /* On the home page of a small phone the notice would land on the price and the
     buttons, so there it waits until they have scrolled clear of it. Nothing
     that sets a cookie runs before a choice, so waiting is safe. */
  if (!chosen) setTimeout(function () {
    var heroTxt = document.querySelector('.hero__txt');
    var tryShow = function () {
      if (heroTxt && heroTxt.getBoundingClientRect().bottom > window.innerHeight - cookie.offsetHeight) return;
      window.removeEventListener('scroll', tryShow);
      if (!chosen) cookie.classList.add('show');
    };
    window.addEventListener('scroll', tryShow, { passive: true });
    tryShow();
  }, 600);

  // delegated on document so the map placeholder's button works too
  document.addEventListener('click', function (e) {
    var btn = e.target.closest('[data-cookie]');
    if (!btn) return;
    var act = btn.getAttribute('data-cookie');

    if (act === 'open') { cookie.classList.add('show'); return; }

    var choice = act === 'all'
      ? { analytics: true, maps: true }
      : { analytics: false, maps: false };
    chosen = true;
    writeConsent(choice);
    applyConsent(choice);
    closeNotice();
  });

  document.addEventListener('keydown', function (e) {
    if (e.key === 'Escape' && cookie.classList.contains('show')) closeNotice();
  });
}


/* mobile action bar: on the home page it waits until the hero is behind you.
   Inner pages have no hero, so it shows straight away. */
var bar = document.getElementById('bar');
if (bar) {
  var heroEl = document.getElementById('top');
  if (heroEl && 'IntersectionObserver' in window) {
    new IntersectionObserver(function (en) {
      bar.classList.toggle('show', !en[0].isIntersecting);
    }, { threshold: 0 }).observe(heroEl);
  } else {
    bar.classList.add('show');
  }
}

/* ── Lightbox ──────────────────────────────────────────────────────────────
   Any gallery photo opens enlarged. Focus moves to the close button and
   returns to the thumbnail on close, Escape and backdrop both dismiss, and
   the page behind is locked from scrolling. */
(function () {
  var lb = document.getElementById('lightbox');
  if (!lb) return;
  var img = document.getElementById('lbImg');
  var cap = document.getElementById('lbCap');
  var closeBtn = document.getElementById('lbClose');
  var opener = null;

  var reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  var anim = null;

  // rAF is suspended in background tabs, so pair it with a timer and take
  // whichever fires first — the panel must never be left half-open.
  function soon(fn) {
    var done = false;
    var run = function () { if (done) return; done = true; fn(); };
    requestAnimationFrame(run);
    setTimeout(run, 50);
  }

  // FLIP: show the image where the thumbnail is, then animate it to where it
  // belongs. Reversed on close, so the photo appears to grow out of the grid
  // and shrink back into it.
  function flip(from, back) {
    if (reduced || !from) return null;
    var a = from.getBoundingClientRect();
    var b = img.getBoundingClientRect();
    if (!b.width || !b.height) return null;
    var sx = a.width / b.width, sy = a.height / b.height;
    var tx = a.left - b.left, ty = a.top - b.top;
    var thumb = 'translate(' + tx + 'px,' + ty + 'px) scale(' + sx + ',' + sy + ')';
    var frames = back ? ['none', thumb] : [thumb, 'none'];
    return img.animate(
      [{ transform: frames[0] }, { transform: frames[1] }],
      { duration: back ? 260 : 340, easing: back ? 'cubic-bezier(.4,0,.7,.3)' : 'cubic-bezier(.2,.8,.25,1)', fill: 'both' }
    );
  }

  function open(src, alt, caption, from) {
    opener = from;
    img.src = src;
    img.alt = alt || '';
    cap.textContent = caption || '';
    cap.hidden = !caption;
    lb.classList.add('mounted');
    document.body.classList.add('lb-open');

    // Open on the next frame regardless of image state — the panel must never
    // depend on a load event that may not fire for a cached image.
    soon(function () {
      lb.classList.add('show');
      closeBtn.focus({ preventScroll: true });
      if (anim) { anim.cancel(); anim = null; }
      anim = flip(from, false);
      // if the bitmap had no size yet, run the zoom once it does
      if (!anim && !(img.complete && img.naturalWidth)) {
        img.addEventListener('load', function () {
          if (anim) anim.cancel();
          anim = flip(from, false);
        }, { once: true });
      }
    });
  }

  function close() {
    if (!lb.classList.contains('mounted')) return;
    lb.classList.remove('show');
    if (anim) anim.cancel();
    anim = flip(opener, true);
    var done = function () {
      lb.classList.remove('mounted');
      document.body.classList.remove('lb-open');
      img.src = '';
      if (opener && opener.focus) opener.focus({ preventScroll: true });
      opener = null;
    };
    if (anim) anim.onfinish = done; else setTimeout(done, reduced ? 0 : 260);
  }

  document.addEventListener('click', function (e) {
    var frame = e.target.closest('.shot__f');
    if (frame) {
      var i = frame.querySelector('img');
      if (!i || !i.currentSrc && !i.src) return;
      var fig = frame.closest('figure');
      var fc = fig && fig.querySelector('figcaption');
      e.preventDefault();
      open(i.currentSrc || i.src, i.alt, fc ? fc.textContent.trim() : '', frame);
      return;
    }
    if (e.target.closest('#lbClose') || e.target === lb) close();
  });

  document.addEventListener('keydown', function (e) {
    if (!lb.classList.contains('mounted')) return;
    if (e.key === 'Escape') { close(); return; }
    if (e.key === 'Tab') { e.preventDefault(); closeBtn.focus(); }   // single focusable
  });

  // make the frames reachable by keyboard
  document.querySelectorAll('.shot__f').forEach(function (f) {
    f.setAttribute('tabindex', '0');
    f.setAttribute('role', 'button');
    var i = f.querySelector('img');
    f.setAttribute('aria-label', 'Enlarge photo' + (i && i.alt ? ': ' + i.alt : ''));
    f.addEventListener('keydown', function (e) {
      if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); f.click(); }
    });
  });
})();

