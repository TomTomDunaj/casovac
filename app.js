(function () {
  "use strict";

  var PRESETS = {
    "30/10": [30, 10, 8],
    "40/20": [40, 20, 8],
    "45/15": [45, 15, 6],
    "Tabata 20/10": [20, 10, 8],
  };

  var LABEL = {
    idle: "Pripravené",
    prep: "Priprav sa",
    work: "Cvičenie",
    rest: "Pauza",
    done: "Hotovo",
  };

  var STYLE_LABELS = {
    pistalka: "Píšťalka",
    bzuciak: "Bzučiak",
    sirena: "Siréna",
    klasicky: "Jemný",
  };

  var STYLES = {
    pistalka: {
      work: [
        { f: 2800, d: 0.12, t: 0, w: "square" },
        { f: 2800, d: 0.12, t: 0.17, w: "square" },
        { f: 2800, d: 0.3, t: 0.34, w: "square" },
      ],
      rest: [{ f: 1800, d: 0.7, t: 0, w: "square" }],
      tick: [{ f: 2800, d: 0.09, t: 0, w: "square" }],
      done: [
        { f: 2800, d: 0.2, t: 0, w: "square" },
        { f: 2800, d: 0.2, t: 0.3, w: "square" },
        { f: 2800, d: 1.0, t: 0.6, w: "square" },
      ],
    },
    bzuciak: {
      work: [{ f: 440, d: 0.8, t: 0, w: "sawtooth" }],
      rest: [
        { f: 330, d: 0.35, t: 0, w: "sawtooth" },
        { f: 330, d: 0.35, t: 0.45, w: "sawtooth" },
      ],
      tick: [{ f: 440, d: 0.12, t: 0, w: "sawtooth" }],
      done: [
        { f: 440, d: 0.3, t: 0, w: "sawtooth" },
        { f: 440, d: 0.3, t: 0.4, w: "sawtooth" },
        { f: 440, d: 1.0, t: 0.8, w: "sawtooth" },
      ],
    },
    sirena: {
      work: [{ f: 700, f2: 2200, d: 0.7, t: 0, w: "square" }],
      rest: [{ f: 2200, f2: 700, d: 0.7, t: 0, w: "square" }],
      tick: [{ f: 1600, d: 0.09, t: 0, w: "square" }],
      done: [
        { f: 700, f2: 2200, d: 0.5, t: 0, w: "square" },
        { f: 2200, f2: 700, d: 0.5, t: 0.5, w: "square" },
        { f: 700, f2: 2200, d: 0.5, t: 1.0, w: "square" },
      ],
    },
    klasicky: {
      work: [{ f: 1000, d: 0.5, t: 0, w: "triangle" }],
      rest: [
        { f: 500, d: 0.35, t: 0, w: "triangle" },
        { f: 500, d: 0.35, t: 0.45, w: "triangle" },
      ],
      tick: [{ f: 700, d: 0.1, t: 0, w: "triangle" }],
      done: [
        { f: 1000, d: 0.25, t: 0, w: "triangle" },
        { f: 1000, d: 0.25, t: 0.35, w: "triangle" },
        { f: 1300, d: 0.7, t: 0.7, w: "triangle" },
      ],
    },
  };

  var THEME = {
    idle: "#1f6feb",
    prep: "#ffb020",
    work: "#1f6feb",
    rest: "#ffe14a",
    done: "#14944f",
  };

  var STORAGE_KEY = "casovac-settings";

  var preset = "30/10";
  var work = "30";
  var rest = "10";
  var rounds = "8";
  var prepOn = true;
  var style = "pistalka";
  var err = "";
  var focusOpen = false;

  var st = {
    phase: "idle",
    round: 0,
    end: 0,
    pausedLeft: 0,
    running: false,
    lastSec: -1,
    len: 30,
  };

  var ctxRef = null;
  var outRef = null;
  var wavs = {};
  var primed = {};
  var wakeLock = null;

  var el = {
    app: document.getElementById("app"),
    phase: document.getElementById("phase"),
    time: document.getElementById("time"),
    meta: document.getElementById("meta"),
    bar: document.getElementById("bar"),
    start: document.getElementById("start"),
    fullscreen: document.getElementById("fullscreen"),
    reset: document.getElementById("reset"),
    test: document.getElementById("test"),
    err: document.getElementById("err"),
    presets: document.getElementById("presets"),
    styles: document.getElementById("styles"),
    work: document.getElementById("work"),
    rest: document.getElementById("rest"),
    rounds: document.getElementById("rounds"),
    prep: document.getElementById("prep"),
    focus: document.getElementById("focus"),
    fPhase: document.getElementById("f-phase"),
    fTime: document.getElementById("f-time"),
    fMeta: document.getElementById("f-meta"),
    fBar: document.getElementById("f-bar"),
    fHint: document.getElementById("f-hint"),
    close: document.getElementById("close"),
    theme: document.querySelector('meta[name="theme-color"]'),
  };

  function fmt(s) {
    var m = Math.floor(s / 60);
    var r = s % 60;
    return m + ":" + (r < 10 ? "0" : "") + r;
  }

  function cfg() {
    return {
      W: Math.max(1, parseInt(work, 10) || 30),
      R: Math.max(0, parseInt(rest, 10) || 0),
      N: Math.max(1, parseInt(rounds, 10) || 1),
      style: style,
    };
  }

  function waveAt(w, ph) {
    var x = ph - Math.floor(ph);
    if (w === "square") return x < 0.5 ? 1 : -1;
    if (w === "sawtooth") return 2 * x - 1;
    if (w === "triangle") return x < 0.5 ? 4 * x - 1 : 3 - 4 * x;
    return Math.sin(2 * Math.PI * x);
  }

  function makeWav(segs) {
    var rate = 22050;
    var total = 0;
    for (var i = 0; i < segs.length; i++) total = Math.max(total, segs[i].t + segs[i].d);
    var n = Math.ceil((total + 0.05) * rate);
    var buf = new ArrayBuffer(44 + n * 2);
    var dv = new DataView(buf);
    function str(o, t) {
      for (var k = 0; k < t.length; k++) dv.setUint8(o + k, t.charCodeAt(k));
    }
    str(0, "RIFF");
    dv.setUint32(4, 36 + n * 2, true);
    str(8, "WAVE");
    str(12, "fmt ");
    dv.setUint32(16, 16, true);
    dv.setUint16(20, 1, true);
    dv.setUint16(22, 1, true);
    dv.setUint32(24, rate, true);
    dv.setUint32(28, rate * 2, true);
    dv.setUint16(32, 2, true);
    dv.setUint16(34, 16, true);
    str(36, "data");
    dv.setUint32(40, n * 2, true);
    for (var sample = 0; sample < n; sample++) {
      var time = sample / rate;
      var v = 0;
      for (var s = 0; s < segs.length; s++) {
        var seg = segs[s];
        var lt = time - seg.t;
        if (lt >= 0 && lt < seg.d) {
          var f2 = seg.f2 == null ? seg.f : seg.f2;
          var ph = seg.f * lt + ((f2 - seg.f) * lt * lt) / (2 * seg.d);
          var env = Math.min(1, lt / 0.004, (seg.d - lt) / 0.01);
          v += waveAt(seg.w, ph) * env;
        }
      }
      dv.setInt16(44 + sample * 2, Math.max(-1, Math.min(1, v * 0.98)) * 32767, true);
    }
    var bytes = new Uint8Array(buf);
    var bin = "";
    var chunk = 0x8000;
    for (var p = 0; p < bytes.length; p += chunk) {
      bin += String.fromCharCode.apply(null, bytes.subarray(p, p + chunk));
    }
    return "data:audio/wav;base64," + btoa(bin);
  }

  function tone(seg, lead) {
    if (!ctxRef || !outRef) return;
    var t = ctxRef.currentTime + lead + seg.t;
    var osc = ctxRef.createOscillator();
    var gain = ctxRef.createGain();
    osc.type = seg.w;
    osc.frequency.setValueAtTime(seg.f, t);
    if (seg.f2) osc.frequency.linearRampToValueAtTime(seg.f2, t + seg.d);
    gain.gain.setValueAtTime(0.0001, t);
    gain.gain.exponentialRampToValueAtTime(1.0, t + 0.005);
    gain.gain.setValueAtTime(1.0, t + Math.max(0.01, seg.d - 0.015));
    gain.gain.exponentialRampToValueAtTime(0.0001, t + seg.d);
    osc.connect(gain);
    gain.connect(outRef);
    osc.start(t);
    osc.stop(t + seg.d + 0.05);
  }

  function audioEl(styleName, kind) {
    var key = styleName + "-" + kind;
    if (!wavs[key]) {
      var audio = new Audio(makeWav(STYLES[styleName][kind]));
      audio.setAttribute("playsinline", "");
      audio.preload = "auto";
      wavs[key] = audio;
    }
    return wavs[key];
  }

  function primeStyle(styleName) {
    ["work", "rest", "tick", "done"].forEach(function (kind) {
      var key = styleName + "-" + kind;
      if (primed[key]) return;
      try {
        var audio = audioEl(styleName, kind);
        audio.volume = 0;
        var play = audio.play();
        var restore = function () {
          audio.pause();
          try {
            audio.currentTime = 0;
          } catch (e) {
            /* ignore */
          }
          audio.volume = 1;
        };
        if (play && play.then) {
          play.then(function () {
            primed[key] = true;
            restore();
          }).catch(function () {
            audio.volume = 1;
          });
        }
      } catch (e) {
        /* bez súboru */
      }
    });
  }

  function playWav(styleName, kind) {
    try {
      var audio = audioEl(styleName, kind);
      audio.volume = 1;
      try {
        audio.currentTime = 0;
      } catch (e) {
        /* ignore */
      }
      var play = audio.play();
      if (play && play.catch) play.catch(function () {});
    } catch (e) {
      /* bez zvuku */
    }
  }

  function beep(kind, styleOverride) {
    var sty = styleOverride || cfg().style;
    var segs = STYLES[sty][kind];
    try {
      if (typeof navigator !== "undefined" && navigator.vibrate) {
        navigator.vibrate(kind === "tick" ? 80 : kind === "rest" ? [250, 100, 250] : 500);
      }
    } catch (e) {
      /* bez vibrácie */
    }
    if (ctxRef && ctxRef.state !== "closed") {
      try {
        var lead = ctxRef.state === "running" ? 0 : 0.12;
        if (ctxRef.state !== "running") {
          var resumed = ctxRef.resume();
          if (resumed && resumed.catch) resumed.catch(function () {});
        }
        for (var i = 0; i < segs.length; i++) tone(segs[i], lead);
        return;
      } catch (e) {
        /* skúsi súbor */
      }
    }
    playWav(sty, kind);
  }

  // iOS Safari starts audio only from a user gesture. Resume the context and
  // play a one-sample buffer in that same tap before any timer callback.
  function unlockAudio() {
    try {
      if (!ctxRef) {
        var Ctx = window.AudioContext || window.webkitAudioContext;
        if (!Ctx) return;
        var ctx = new Ctx();
        var comp = ctx.createDynamicsCompressor();
        comp.threshold.value = -12;
        comp.knee.value = 0;
        comp.ratio.value = 20;
        comp.attack.value = 0.001;
        comp.release.value = 0.05;
        var master = ctx.createGain();
        master.gain.value = 2.5;
        master.connect(comp);
        comp.connect(ctx.destination);
        ctxRef = ctx;
        outRef = master;
      }
      var resumed = ctxRef.resume();
      if (resumed && resumed.catch) resumed.catch(function () {});
      var buffer = ctxRef.createBuffer(1, 1, 22050);
      var src = ctxRef.createBufferSource();
      src.buffer = buffer;
      src.connect(ctxRef.destination);
      src.start(0);
    } catch (e) {
      /* ignore */
    }
  }

  function keepAwake() {
    try {
      if (navigator.wakeLock && !wakeLock) {
        navigator.wakeLock
          .request("screen")
          .then(function (lock) {
            wakeLock = lock;
            lock.addEventListener("release", function () {
              wakeLock = null;
            });
          })
          .catch(function () {});
      }
    } catch (e) {
      /* nedostupné */
    }
  }

  function releaseAwake() {
    try {
      if (wakeLock) {
        var current = wakeLock;
        wakeLock = null;
        current.release().catch(function () {});
      }
    } catch (e) {
      /* nedostupné */
    }
  }

  function enter(phase, round) {
    var c = cfg();
    var len = phase === "prep" ? 5 : phase === "work" ? c.W : phase === "rest" ? c.R : 0;
    st.phase = phase;
    st.round = round;
    st.len = len;
    st.end = Date.now() + len * 1000;
    st.lastSec = len;
    if (phase === "work") beep("work");
    if (phase === "rest") beep("rest");
    if (phase === "done") {
      beep("done");
      st.running = false;
      releaseAwake();
    }
  }

  function advance() {
    var c = cfg();
    if (st.phase === "prep") enter("work", 1);
    else if (st.phase === "work") {
      if (st.round >= c.N) enter("done", st.round);
      else if (c.R > 0) enter("rest", st.round);
      else enter("work", st.round + 1);
    } else if (st.phase === "rest") enter("work", st.round + 1);
  }

  function view() {
    var c = cfg();
    var active = st.phase !== "idle" && st.phase !== "done";
    var left = active
      ? Math.max(0, Math.ceil((st.running ? st.end - Date.now() : st.pausedLeft || st.end - Date.now()) / 1000))
      : st.phase === "idle"
        ? c.W
        : 0;
    var shown = active ? Math.min(left, st.lastSec >= 0 ? st.lastSec : left) : left;
    var pct = active ? Math.min(100, Math.max(0, (1 - shown / (st.len || 1)) * 100)) : st.phase === "done" ? 100 : 0;
    var total = c.N * c.W + (c.N - 1) * c.R;
    return { c: c, active: active, shown: shown, pct: pct, total: total };
  }

  function render() {
    var v = view();
    var paused = v.active && !st.running;
    el.app.dataset.phase = st.phase;
    el.focus.dataset.phase = st.phase;
    el.phase.textContent = LABEL[st.phase] + (paused ? " (pozastavené)" : "");
    el.time.textContent = fmt(v.shown);
    el.meta.textContent = st.round > 0 ? "Kolo " + st.round + " / " + v.c.N : v.c.N + " kôl, spolu " + fmt(v.total);
    el.bar.style.width = v.pct + "%";
    el.start.textContent = st.running ? "Pauza" : v.active ? "Pokračovať" : "Štart";
    el.fPhase.textContent = LABEL[st.phase] + (paused ? " · pauza" : "");
    el.fTime.textContent = fmt(v.shown);
    el.fMeta.textContent = st.round > 0 ? "Kolo " + st.round + " / " + v.c.N : v.c.N + " kôl";
    el.fBar.style.width = v.pct + "%";
    el.fHint.textContent = st.running ? "Ťukni pre pauzu" : v.active ? "Ťukni pre pokračovanie" : "Ťukni pre štart";
    if (el.theme) el.theme.setAttribute("content", focusOpen ? THEME[st.phase] : THEME.idle);
    document.title = st.running ? fmt(v.shown) + " · " + LABEL[st.phase] : "Časovač";

    var presetButtons = el.presets.querySelectorAll("button");
    for (var i = 0; i < presetButtons.length; i++) {
      presetButtons[i].setAttribute("aria-pressed", presetButtons[i].dataset.preset === preset ? "true" : "false");
    }
    var styleButtons = el.styles.querySelectorAll("button");
    for (var j = 0; j < styleButtons.length; j++) {
      styleButtons[j].setAttribute("aria-pressed", styleButtons[j].dataset.style === style ? "true" : "false");
    }
    el.prep.setAttribute("aria-checked", prepOn ? "true" : "false");
    if (err) {
      el.err.hidden = false;
      el.err.textContent = "Chyba: " + err;
    } else {
      el.err.hidden = true;
      el.err.textContent = "";
    }
  }

  function saveSettings() {
    try {
      localStorage.setItem(
        STORAGE_KEY,
        JSON.stringify({
          preset: preset,
          work: work,
          rest: rest,
          rounds: rounds,
          prepOn: prepOn,
          style: style,
        })
      );
    } catch (e) {
      /* súkromné prehliadanie */
    }
  }

  function loadSettings() {
    try {
      var raw = localStorage.getItem(STORAGE_KEY);
      if (!raw) return;
      var data = JSON.parse(raw);
      if (!data || typeof data !== "object") return;
      if (typeof data.work === "string") work = data.work;
      if (typeof data.rest === "string") rest = data.rest;
      if (typeof data.rounds === "string") rounds = data.rounds;
      if (typeof data.prepOn === "boolean") prepOn = data.prepOn;
      if (typeof data.style === "string" && STYLES[data.style]) style = data.style;
      if (typeof data.preset === "string") preset = data.preset;
      var c = cfg();
      if (!PRESETS[preset] || PRESETS[preset][0] !== c.W || PRESETS[preset][1] !== c.R || PRESETS[preset][2] !== c.N) {
        preset = "";
      }
    } catch (e) {
      /* poškodené nastavenie */
    }
  }

  function syncInputs() {
    el.work.value = work;
    el.rest.value = rest;
    el.rounds.value = rounds;
  }

  function start() {
    try {
      unlockAudio();
      keepAwake();
      if (st.phase === "idle" || st.phase === "done") {
        st.running = true;
        if (prepOn) enter("prep", 0);
        else enter("work", 1);
      } else {
        st.end = Date.now() + st.pausedLeft;
        st.running = true;
      }
      primeStyle(style);
    } catch (e) {
      err = String(e);
    }
    render();
  }

  function pause() {
    st.pausedLeft = Math.max(0, st.end - Date.now());
    st.running = false;
    releaseAwake();
    render();
  }

  function reset() {
    st.running = false;
    st.phase = "idle";
    st.round = 0;
    st.lastSec = -1;
    releaseAwake();
    render();
  }

  function choosePreset(name) {
    var values = PRESETS[name];
    if (!values) return;
    preset = name;
    work = String(values[0]);
    rest = String(values[1]);
    rounds = String(values[2]);
    syncInputs();
    saveSettings();
    render();
  }

  function chooseStyle(name) {
    if (!STYLES[name]) return;
    style = name;
    saveSettings();
    unlockAudio();
    beep("work", name);
    primeStyle(name);
    render();
  }

  function openFocus() {
    focusOpen = true;
    el.focus.hidden = false;
    document.body.classList.add("focus-open");
    try {
      var root = document.documentElement;
      if (root.requestFullscreen) root.requestFullscreen().catch(function () {});
      else if (root.webkitRequestFullscreen) root.webkitRequestFullscreen();
    } catch (e) {
      /* iPhone nepodporuje */
    }
    try {
      if (screen.orientation && screen.orientation.lock) {
        screen.orientation.lock("portrait").catch(function () {});
      }
    } catch (e) {
      /* ignore */
    }
    setTimeout(function () {
      try {
        window.scrollTo(0, 0);
      } catch (e) {
        /* ignore */
      }
    }, 30);
    var h = window.screen ? Math.max(window.innerHeight, window.screen.height - 40) : window.innerHeight;
    el.focus.style.minHeight = h + "px";
    render();
  }

  function closeFocus() {
    focusOpen = false;
    el.focus.hidden = true;
    document.body.classList.remove("focus-open");
    el.focus.style.minHeight = "";
    try {
      if (document.fullscreenElement && document.exitFullscreen) document.exitFullscreen().catch(function () {});
      else if (document.webkitFullscreenElement && document.webkitExitFullscreen) document.webkitExitFullscreen();
    } catch (e) {
      /* ignore */
    }
    render();
  }

  function buildChoices() {
    Object.keys(PRESETS).forEach(function (name) {
      var button = document.createElement("button");
      button.type = "button";
      button.dataset.preset = name;
      button.textContent = name;
      button.setAttribute("aria-pressed", "false");
      button.addEventListener("click", function () {
        choosePreset(name);
      });
      el.presets.appendChild(button);
    });
    Object.keys(STYLE_LABELS).forEach(function (key) {
      var button = document.createElement("button");
      button.type = "button";
      button.dataset.style = key;
      button.textContent = STYLE_LABELS[key];
      button.setAttribute("aria-pressed", "false");
      button.addEventListener("click", function () {
        chooseStyle(key);
      });
      el.styles.appendChild(button);
    });
  }

  el.start.addEventListener("click", function () {
    if (st.running) pause();
    else start();
  });
  el.fullscreen.addEventListener("click", openFocus);
  el.reset.addEventListener("click", reset);
  el.test.addEventListener("click", function () {
    err = "";
    unlockAudio();
    beep("work");
    primeStyle(style);
    render();
  });
  el.prep.addEventListener("click", function () {
    prepOn = !prepOn;
    saveSettings();
    render();
  });

  function onNumber(input, assign) {
    input.addEventListener("input", function () {
      assign(input.value);
      preset = "";
      saveSettings();
      render();
    });
  }
  onNumber(el.work, function (value) {
    work = value;
  });
  onNumber(el.rest, function (value) {
    rest = value;
  });
  onNumber(el.rounds, function (value) {
    rounds = value;
  });

  el.focus.addEventListener("click", function () {
    if (st.running) pause();
    else start();
  });
  el.close.addEventListener("click", function (event) {
    event.stopPropagation();
    closeFocus();
  });

  document.addEventListener("keydown", function (event) {
    if (event.key === "Escape" && focusOpen) {
      closeFocus();
      return;
    }
    if (event.key === " " || event.code === "Space") {
      var tag = document.activeElement && document.activeElement.tagName;
      if (tag === "INPUT" || tag === "BUTTON" || tag === "TEXTAREA") return;
      event.preventDefault();
      if (st.running) pause();
      else start();
    }
  });

  document.addEventListener("visibilitychange", function () {
    if (document.visibilityState === "visible" && st.running) keepAwake();
  });

  setInterval(function () {
    try {
      if (!st.running) return;
      var leftMs = st.end - Date.now();
      var left = Math.max(0, Math.ceil(leftMs / 1000));
      if (left !== st.lastSec) {
        st.lastSec = left;
        if (left > 0 && left <= 3) beep("tick");
        render();
      }
      if (leftMs <= 0) {
        advance();
        render();
      }
    } catch (e) {
      err = String(e);
      render();
    }
  }, 100);

  if ("serviceWorker" in navigator) {
    window.addEventListener("load", function () {
      navigator.serviceWorker.register("./sw.js").catch(function () {});
    });
  }

  buildChoices();
  loadSettings();
  syncInputs();
  render();
})();
