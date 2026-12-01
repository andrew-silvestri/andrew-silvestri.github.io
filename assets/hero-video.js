/* The home page's hero since 2026-11-15: a piano-studio render (a skeleton
 * playing a nocturne), looped, and muted until the reader presses the Sound
 * button (added 2026-11-15, Andrew's request). Since 2026-12-01 it is the whole
 * 2:01 clip of the v9.0 render at 60 fps (Andrew's request: "the whole clip
 * smoothly"); before that it was a 30-second loop in three mp4 files.
 *
 * SOUND. Browsers autoplay only muted video, so it starts muted and the button
 * (.herosound, in index.html, outside #hero because #hero is aria-hidden and
 * pointer-events:none) unmutes it - a click is the gesture that allows audio.
 * The button exists only while the film can play: hidden with JS off, under
 * reduced motion and under Data Saver, as the film is. With sound on, leaving
 * the band still pauses it: sound from a picture nobody can see, with its
 * control scrolled away, is the worse failure. The audio fades out over the
 * last 1.5 s so the loop does not cut mid-phrase.
 *
 * THIS REVERSES A DECISION hero.js's header records - "Nothing is a video" -
 * and the reversal is Andrew's own, made on 2026-11-15. hero.js is kept, unloaded,
 * in assets/: putting it back is swapping the <script> tag in index.html and
 * emptying #hero. Its captions are still checked by verify_hero_systems.js.
 *
 * What carries over from hero.js, because each one was a bug or a measurement:
 *  - This is a plain <script src> with no defer and no async, so it runs before
 *    first paint and the band has its height when the page first paints (CLS 0,
 *    measured for hero.js on 2026-09-07). Do not make it async.
 *  - The band is measured, not computed from a constant: the navband's height
 *    changes when the nav collapses below 620.
 *  - Leaving the band FADES the hero (body.hero-idle, 300ms in style.css) and
 *    pauses it after the fade; a stopped picture in the margins reads as a crash,
 *    a fade reads as a departure.
 *  - The motion contract (motion.js): with data-motion="off" nothing plays and
 *    nothing is downloaded but the poster, which is the video's first frame.
 *    "motionchange" tears playback down or brings it back.
 *
 * What is new: the band is min(viewport less navband, width * 9/16). hero.js
 * filled the whole first screen because a simulation can be drawn at any
 * aspect; a 16:9 film cover-cropped into a 390x793 phone band shows 28% of its
 * width. The rule is now "the whole picture on arrival, never more than the
 * screen", and on a 1440x900 desktop the two rules differ by 13px.
 *
 * HOW THE WHOLE CLIP FITS. The render is 1.13 GB (4K60). One file of it at a
 * quality worth showing is over the 50 MB that publish.sh allows, so it is cut
 * into 4-second segments that play as one picture (HLS, fMP4): nobody downloads
 * more than a few segments past where they stopped watching, and a line too
 * slow for the large picture steps down to a small one instead of stalling.
 * The versions, in assets/nocturne-v9/:
 *   av1.m3u8    1080p60, 720p60 and 540p30, AV1 10-bit - where the machine says
 *               it decodes AV1 smoothly and in hardware (mediaCapabilities)
 *   h264.m3u8   720p60 and 540p30 - everything else
 *   phone.m3u8  540p30 only - under 700px, where the band is ~390x219
 * The render's speckle and hatching are redrawn 6 times a second while the
 * camera moves, and noise is what codecs cannot shrink. hero_hls.sh makes all
 * of it from the render.
 *
 * hls.js (vendor/, Apache 2.0, pinned) plays it; a browser with no MediaSource
 * (iPhones before iOS 17.1) plays the playlist natively. It is fetched here and
 * not by a <script> tag, so a reader who gets the still never downloads it.
 *
 * Cache: bust_cache.py cannot see a URL inside a playlist, so the folder and the
 * vendor file carry their version in the NAME. A new render takes a new folder;
 * never replace segments in place, or a browser mixes two films.
 */
(function () {
  var hero = document.getElementById('hero');
  var v = hero && hero.querySelector('video');
  if (!v) return;
  var root = document.documentElement;
  var nb = document.querySelector('.navband');
  var band = document.querySelector('.heroband');
  var btn = document.querySelector('.herosound button');

  /* Data Saver asks for exactly this: no 30 seconds of video nobody clicked. */
  var save = !!(navigator.connection && navigator.connection.saveData);
  var still = root.dataset.motion !== 'on' || save;
  var loaded = false, inView = false;

  function resize() {
    var W = window.innerWidth, H = window.innerHeight;
    var top = nb ? nb.getBoundingClientRect().height : 0;
    var h = Math.max(0, Math.min(H - top, W * 9 / 16));
    if (band) band.style.height = h + 'px';
    v.style.top = top + 'px';
    v.style.height = h + 'px';
  }

  var dir = v.getAttribute('data-hls');
  var hls = null, ready = false, stopped = false;

  /* Which playlist. Asked of the machine, not guessed from a codec string:
     1080p60 10-bit AV1 decoded in software is how a hero drops frames. */
  function pick() {
    if (window.innerWidth < 700) return Promise.resolve('phone.m3u8');
    var mc = navigator.mediaCapabilities;
    if (!mc || !mc.decodingInfo) return Promise.resolve('h264.m3u8');
    return mc.decodingInfo({ type: 'media-source', video: {
      contentType: 'video/mp4; codecs="av01.0.09M.10"',
      width: 1920, height: 1080, bitrate: 5000000, framerate: 60
    } }).then(function (r) {
      return r.supported && r.smooth && r.powerEfficient ? 'av1.m3u8' : 'h264.m3u8';
    }).catch(function () { return 'h264.m3u8'; });
  }

  function attach(url) {
    var Hls = window.Hls;
    if (Hls && Hls.isSupported()) {
      hls = new Hls({
        maxBufferLength: 16,            /* what an abandoned visit can waste */
        maxMaxBufferLength: 16,
        maxBufferSize: 0,               /* seconds decide, not its 60 MB */
        backBufferLength: Infinity,     /* the second pass plays from memory */
        autoStartLoad: false,
        abrEwmaDefaultEstimate: 8000000,
        capLevelToPlayerSize: true
      });
      var tries = 0;
      hls.on(Hls.Events.ERROR, function (_, d) {
        if (!d.fatal || !hls) return;
        if (++tries > 3) { hls.destroy(); hls = null; ready = false; return; }
        if (d.type === Hls.ErrorTypes.MEDIA_ERROR) hls.recoverMediaError();
        else hls.startLoad();
      });
      hls.on(Hls.Events.MANIFEST_PARSED, function (_, d) {
        /* Start on the large picture. Left to itself hls.js times the playlists
           - files of 2 KB, so it measures latency - and on the live site opened
           with 12 s of 540p on a line that carries 1080p. A line that is slower
           than that is found out by the first segment, which hls.js abandons
           for a smaller one. navigator.connection.downlink is not asked: in a
           fresh Chrome it answered under 6 Mbps on localhost. */
        hls.startLevel = d.levels.length - 1;
        hls.startLoad();
        ready = true;
        play();
      });
      hls.loadSource(url);
      hls.attachMedia(v);
    } else if (v.canPlayType('application/vnd.apple.mpegurl')) {
      v.src = url;
      ready = true;
      play();
    }
    /* Neither: the poster stays, as it does when autoplay is refused. */
  }

  function load() {
    if (loaded) return;
    loaded = true;
    var s = document.createElement('script');
    s.src = v.getAttribute('data-lib');
    s.onload = s.onerror = function () {
      pick().then(function (n) { attach(dir + n); });
    };
    document.head.appendChild(s);
  }
  function play() {
    if (still || document.hidden || !inView) return;
    load();
    if (!ready) return;                 /* attach() calls back when it is */
    if (hls && stopped) { hls.startLoad(); stopped = false; }
    var p = v.play();
    /* Refused autoplay (iOS Low Power Mode, a browser setting) leaves the
       poster, which is the first frame: the page is a still, not broken. */
    if (p && p.catch) p.catch(function () {});
  }

  var fadeT = 0;
  function hide() {
    inView = false;
    document.body.classList.add('hero-idle');
    clearTimeout(fadeT);
    fadeT = setTimeout(function () { v.pause(); }, 380);
  }
  function show() {
    inView = true;
    clearTimeout(fadeT);
    document.body.classList.remove('hero-idle');
    play();
  }

  var io = null;
  function observe() {
    if (io) return;
    if ('IntersectionObserver' in window && band) {
      io = new IntersectionObserver(function (e) {
        if (e[0].isIntersecting) show(); else hide();
      }, { threshold: 0 });
      io.observe(band);
    } else show();
  }

  function sound(on) {
    v.muted = !on;
    if (btn) btn.setAttribute('aria-pressed', on ? 'true' : 'false');
  }
  if (btn) btn.addEventListener('click', function () {
    sound(v.muted);
    /* Also the way back from a refused autoplay: this click is a gesture. */
    if (!v.muted) play();
  });

  document.body.classList.add('hero-live');
  resize();
  if (!still) observe();
  if (btn) btn.hidden = still;

  var rt;
  window.addEventListener('resize', function () {
    clearTimeout(rt);
    rt = setTimeout(resize, 180);
  });
  document.addEventListener('visibilitychange', function () {
    if (document.hidden) v.pause(); else play();
  });
  document.addEventListener('motionchange', function (e) {
    still = e.detail !== 'on' || save;
    if (btn) btn.hidden = still;
    if (still) {
      sound(false);
      if (io) { io.disconnect(); io = null; }
      clearTimeout(fadeT);
      document.body.classList.remove('hero-idle');
      v.pause();
      if (hls) { hls.stopLoad(); stopped = true; }
      if (ready) v.currentTime = 0;    /* back to the poster's frame */
    } else observe();
  });
}());
