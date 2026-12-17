/* Cinematic deck engine for SENG 481 Team 25. Plain JavaScript, no dependencies, no network.
 * Keys: Right/Space = next step or slide, Left = back, N = speaker notes, F = full screen, Home/End.
 * URL hash #7 opens slide 7. Print (Ctrl/Cmd+P) gives one flat page per slide. */
(function () {
  'use strict';

  // Every number on the slides comes from here or from the HTML next to its source in the speaker notes.
  var DATA = {
    // backend/eval/results/wer.csv (20 synthetic clips, 10 per language)
    wer: [
      { label: 'Whisper small · Turkish', value: 15.56, lang: 'tr' },
      { label: 'Whisper base · Turkish', value: 23.33, lang: 'tr' },
      { label: 'Whisper small · English', value: 11.4, lang: 'en' },
      { label: 'Whisper base · English', value: 10.53, lang: 'en' }
    ],
    // docs/EVALUATION.md "Latency after T-32": per-clip total ms, median of 2 runs
    latency: {
      clips: ['tr0', 'tr1', 'tr2', 'tr3', 'tr4', 'en0', 'en1', 'en2', 'en3', 'en4'],
      before: [2147, 1861, 2147, 3157, 4426, 1802, 2470, 2562, 1430, 2427],
      after: [743, 751, 842, 763, 766, 729, 654, 769, 687, 706]
    }
  };

  var reduced = typeof window !== 'undefined' && window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  /* ---------- pure helpers (tested in deck.test.mjs) ---------- */

  // Camera pose of slide i: the path wanders a little in height and depth and yaws left and right.
  function poseFor(i) {
    return {
      x: i * 2300,
      y: Math.round(Math.sin(i * 0.9) * 240),
      z: -((i % 3) * 320),
      ry: i % 2 === 0 ? -12 : 12
    };
  }

  // Slide transform and the camera (rig) transform that cancels it, so the current slide is exactly flat on screen.
  function slideTransform(p) {
    return 'translate3d(' + p.x + 'px,' + p.y + 'px,' + p.z + 'px) rotateY(' + p.ry + 'deg)';
  }
  function cameraTransform(p) {
    return 'rotateY(' + -p.ry + 'deg) translate3d(' + -p.x + 'px,' + -p.y + 'px,' + -p.z + 'px)';
  }

  function easeOutCubic(t) { return 1 - Math.pow(1 - t, 3); }
  function clamp(v, lo, hi) { return Math.max(lo, Math.min(hi, v)); }
  function formatCount(v, decimals) { return Number(v).toFixed(decimals || 0); }

  // Scale that fits the 1920x1080 stage into a window.
  function fitScale(w, h) { return Math.min(w / 1920, h / 1080); }

  // Perspective projection of the background grid: depth d in (0,1], 1 = far.
  function rowY(d, horizon, bottom) {
    var near = 1 - d;
    return horizon + (bottom - horizon) * near * near;
  }

  var api = { DATA: DATA, poseFor: poseFor, slideTransform: slideTransform, cameraTransform: cameraTransform, easeOutCubic: easeOutCubic, clamp: clamp, formatCount: formatCount, fitScale: fitScale, rowY: rowY };
  if (typeof module !== 'undefined' && module.exports) { module.exports = api; }
  if (typeof document === 'undefined') { return; }

  /* ---------- deck ---------- */

  var stage = document.getElementById('stage');
  var rig = document.getElementById('rig');
  var slides = Array.prototype.slice.call(document.querySelectorAll('.slide'));
  var hud = document.getElementById('hud');
  var hint = document.getElementById('hint');
  var notesBox = document.getElementById('notes');
  var current = -1;
  var shown = 0;   // steps revealed on the current slide

  slides.forEach(function (s, i) {
    s.style.transform = slideTransform(poseFor(i));
    var n = document.createElement('div');
    n.className = 'num';
    n.textContent = String(i + 1).padStart(2, '0') + ' / ' + String(slides.length).padStart(2, '0');
    if (i > 0) { s.appendChild(n); }
  });
  var notesCss = document.createElement('style');
  notesCss.textContent = 'aside.notes{display:none}';
  document.head.appendChild(notesCss);

  function fit() {
    stage.style.transform = 'scale(' + fitScale(window.innerWidth, window.innerHeight) + ')';
  }
  window.addEventListener('resize', fit);
  fit();

  function stepsOf(s) { return Array.prototype.slice.call(s.querySelectorAll('[data-step]')); }

  /* counters */
  function runCounter(el) {
    var end = parseFloat(el.getAttribute('data-count'));
    var dec = parseInt(el.getAttribute('data-decimals') || '0', 10);
    if (reduced) { el.textContent = formatCount(end, dec); return; }
    var t0 = null;
    el.textContent = formatCount(0, dec);
    function frame(ts) {
      if (t0 === null) { t0 = ts; }
      var k = clamp((ts - t0) / 1400, 0, 1);
      el.textContent = formatCount(end * easeOutCubic(k), dec);
      if (k < 1) { requestAnimationFrame(frame); }
    }
    requestAnimationFrame(frame);
  }
  function countersIn(root, onlyUnstepped, slide) {
    Array.prototype.forEach.call(root.querySelectorAll('[data-count]'), function (el) {
      if (onlyUnstepped && el.closest('[data-step]')) { return; }
      runCounter(el);
    });
  }

  /* chart builders (data from DATA) */
  function buildWer() {
    var host = document.getElementById('wer');
    if (!host) { return; }
    host.innerHTML = '';
    DATA.wer.forEach(function (d) {
      var row = document.createElement('div');
      row.className = 'werrow ' + d.lang;
      row.innerHTML = '<span></span><div class="track"><div class="fill"></div></div><span class="val"></span>';
      row.children[0].textContent = d.label;
      row.children[2].textContent = formatCount(d.value, 1) + '%';
      row.querySelector('.fill').setAttribute('data-w', String(d.value));
      host.appendChild(row);
    });
  }
  function buildSkyline() {
    var host = document.getElementById('sky');
    if (!host) { return; }
    host.innerHTML = '';
    var L = DATA.latency;
    var scale = 240 / Math.max.apply(null, L.before);
    ['before', 'after'].forEach(function (key) {
      var row = document.createElement('div');
      row.className = 'row ' + key;
      row.style.left = '110px';
      L[key].forEach(function (v, i) {
        var col = document.createElement('div');
        col.className = 'col';
        var stick = document.createElement('div');
        stick.className = 'stick';
        stick.setAttribute('data-h', String(Math.round(v * scale)));
        var lab = document.createElement('i');
        lab.textContent = String(v);
        stick.appendChild(lab);
        col.appendChild(stick);
        if (key === 'before') {
          var cap = document.createElement('div');
          cap.className = 'cap';
          cap.textContent = L.clips[i];
          col.appendChild(cap);
        }
        row.appendChild(col);
      });
      host.appendChild(row);
    });
  }
  function growCharts(slide, on) {
    Array.prototype.forEach.call(slide.querySelectorAll('.fill'), function (f) {
      f.style.width = on ? f.getAttribute('data-w') * 3.2 + '%' : '0';
    });
    Array.prototype.forEach.call(slide.querySelectorAll('.stick'), function (s) {
      s.style.height = on ? s.getAttribute('data-h') + 'px' : '0';
    });
  }
  buildWer();
  buildSkyline();

  /* navigation */
  function setSlide(i, revealAll) {
    i = clamp(i, 0, slides.length - 1);
    var prev = current;
    if (i === prev && !revealAll) { return; }
    current = i;
    rig.style.transform = cameraTransform(poseFor(i));
    slides.forEach(function (s, k) {
      s.classList.toggle('on', k === i);
      s.classList.toggle('near', Math.abs(k - i) === 1);
    });
    // reset the slide we left, so coming back replays it
    if (prev >= 0 && prev !== i) {
      var old = slides[prev];
      setTimeout(function () {
        if (current === prev) { return; }
        stepsOf(old).forEach(function (e) { e.classList.remove('shown'); });
        growCharts(old, false);
      }, 1300);
    }
    var steps = stepsOf(slides[i]);
    steps.forEach(function (e) { e.classList.toggle('shown', !!revealAll); });
    shown = revealAll ? steps.length : 0;
    setTimeout(function () {
      if (current !== i) { return; }
      growCharts(slides[i], true);
      countersIn(slides[i], true);
      if (revealAll) { countersIn(slides[i], false); }
    }, reduced ? 0 : 700);
    updateChrome();
    if (location.hash !== '#' + (i + 1)) { history.replaceState(null, '', '#' + (i + 1)); }
  }

  function next() {
    var steps = stepsOf(slides[current]);
    if (shown < steps.length) {
      var el = steps[shown];
      el.classList.add('shown');
      shown += 1;
      if (el.hasAttribute('data-count')) { runCounter(el); }
      countersIn(el, false);
    } else if (current < slides.length - 1) {
      setSlide(current + 1, false);
    }
    updateChrome();
  }
  function back() {
    var steps = stepsOf(slides[current]);
    if (shown > 0) {
      shown -= 1;
      steps[shown].classList.remove('shown');
    } else if (current > 0) {
      setSlide(current - 1, true);
    }
    updateChrome();
  }

  function updateChrome() {
    hud.textContent = (current + 1) + ' / ' + slides.length + ' · ' + slides[current].getAttribute('data-title');
    var a = slides[current].querySelector('.notes');
    notesBox.textContent = a ? a.textContent.trim() : '';
  }

  document.addEventListener('keydown', function (e) {
    if (e.metaKey || e.ctrlKey || e.altKey) { return; }
    var k = e.key;
    if (k === 'ArrowRight' || k === ' ' || k === 'PageDown' || k === 'Enter') { e.preventDefault(); next(); }
    else if (k === 'ArrowLeft' || k === 'PageUp' || k === 'Backspace') { e.preventDefault(); back(); }
    else if (k === 'Home') { setSlide(0, false); }
    else if (k === 'End') { setSlide(slides.length - 1, true); }
    else if (k === 'n' || k === 'N') { document.body.classList.toggle('notes'); }
    else if (k === 'f' || k === 'F') {
      if (document.fullscreenElement) { document.exitFullscreen(); }
      else if (document.documentElement.requestFullscreen) { document.documentElement.requestFullscreen(); }
    }
  });
  var tx = null;
  document.addEventListener('touchstart', function (e) { tx = e.changedTouches[0].clientX; }, { passive: true });
  document.addEventListener('touchend', function (e) {
    if (tx === null) { return; }
    var dx = e.changedTouches[0].clientX - tx;
    tx = null;
    if (Math.abs(dx) > 50) { if (dx < 0) { next(); } else { back(); } }
  }, { passive: true });
  // Print: show every slide in its final state at once (numbers set directly, no animation), then restore the live view.
  window.addEventListener('beforeprint', function () {
    document.body.classList.add('printing');
    slides.forEach(function (s) {
      stepsOf(s).forEach(function (e) { e.classList.add('shown'); });
      growCharts(s, true);
      Array.prototype.forEach.call(s.querySelectorAll('[data-count]'), function (el) {
        el.textContent = formatCount(parseFloat(el.getAttribute('data-count')), parseInt(el.getAttribute('data-decimals') || '0', 10));
      });
    });
  });
  window.addEventListener('afterprint', function () {
    document.body.classList.remove('printing');
    var keep = current;
    slides.forEach(function (s, k) {
      if (k === keep) { return; }
      stepsOf(s).forEach(function (e) { e.classList.remove('shown'); });
      growCharts(s, false);
    });
    var steps = stepsOf(slides[keep]);
    steps.forEach(function (e, n) { e.classList.toggle('shown', n < shown); });
  });
  setTimeout(function () { hint.style.opacity = '0'; }, 6000);

  var start = parseInt((location.hash || '#1').slice(1), 10);
  rig.style.transition = 'none';
  setSlide(isNaN(start) ? 0 : start - 1, false);
  requestAnimationFrame(function () { requestAnimationFrame(function () { rig.style.transition = ''; }); });

  /* ---------- background: a speech waveform turning into a perspective floor ---------- */
  var canvas = document.getElementById('bg');
  var ctx = canvas.getContext && canvas.getContext('2d');
  if (!ctx) { return; }
  var W = 0, H = 0, camX = 0, camY = 0, hidden = false;
  function sizeCanvas() {
    var dpr = Math.min(window.devicePixelRatio || 1, 2);
    W = window.innerWidth; H = window.innerHeight;
    canvas.width = Math.round(W * dpr); canvas.height = Math.round(H * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  }
  window.addEventListener('resize', sizeCanvas);
  sizeCanvas();
  document.addEventListener('visibilitychange', function () { hidden = document.hidden; });

  function draw(ts) {
    if (!hidden) {
      var p = poseFor(Math.max(current, 0));
      camX += (p.x - camX) * 0.045;     // the floor slides with the camera: parallax during the flight
      camY += (p.y - camY) * 0.045;
      var t = reduced ? 0 : ts / 1000;
      var horizon = H * 0.42 - camY * 0.05, bottom = H * 1.02;
      var g = ctx.createLinearGradient(0, 0, 0, H);
      g.addColorStop(0, '#0d0e10'); g.addColorStop(horizon / H, '#17130b'); g.addColorStop(1, '#0d0e10');
      ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
      var rows = 22;
      for (var r = 0; r < rows; r++) {
        var d = 1 - r / rows;                     // 1 = far, small = near
        var y = rowY(d, horizon, bottom);
        var amp = (1 - d) * 70 + 4;
        var alpha = 0.08 + (1 - d) * 0.3;
        ctx.beginPath();
        var step = 14;
        for (var x = -20; x <= W + 20; x += step) {
          var u = (x - W / 2) / (W / 2);
          var wave = Math.sin(u * 5 + t * 0.9 + r * 0.6 - camX * 0.0011) * Math.sin(u * 1.7 - t * 0.4 + r * 0.2);
          var yy = y - Math.abs(wave) * amp * (1 - Math.abs(u) * 0.5);
          if (x === -20) { ctx.moveTo(x, yy); } else { ctx.lineTo(x, yy); }
        }
        ctx.strokeStyle = 'rgba(242,169,59,' + alpha.toFixed(3) + ')';
        ctx.lineWidth = 1 + (1 - d) * 1.6;
        ctx.stroke();
      }
    }
    if (!reduced) { requestAnimationFrame(draw); }
  }
  requestAnimationFrame(draw);
})();
