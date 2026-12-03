/* Gedeelde helpers voor host en speler */
(function () {
  const QK = (window.QK = {});

  QK.ID_PREFIX = "sakusei-kerstquiz-";
  QK.CODE_CHARS = "ABCDEFGHJKLMNPQRSTUVWXYZ"; // geen I en O

  QK.$ = (sel, root = document) => root.querySelector(sel);
  QK.$$ = (sel, root = document) => Array.from(root.querySelectorAll(sel));
  QK.esc = (s) =>
    String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  QK.rand = (n) => Math.floor(Math.random() * n);
  QK.uid = () => Math.random().toString(36).slice(2, 10) + Date.now().toString(36).slice(-4);
  QK.makeCode = () => Array.from({ length: 4 }, () => QK.CODE_CHARS[QK.rand(QK.CODE_CHARS.length)]).join("");
  QK.shuffle = (arr) => {
    const a = arr.slice();
    for (let i = a.length - 1; i > 0; i--) {
      const j = QK.rand(i + 1);
      [a[i], a[j]] = [a[j], a[i]];
    }
    return a;
  };
  QK.fmtNum = (n) => {
    if (n === null || n === undefined || n === "" || isNaN(n)) return "–";
    return Number(n).toLocaleString("nl-NL", { maximumFractionDigits: 2 });
  };
  QK.store = {
    get(k, d = null) {
      try {
        const v = localStorage.getItem(k);
        return v ? JSON.parse(v) : d;
      } catch (e) {
        return d;
      }
    },
    set(k, v) {
      try {
        localStorage.setItem(k, JSON.stringify(v));
      } catch (e) {}
    },
    del(k) {
      try {
        localStorage.removeItem(k);
      } catch (e) {}
    },
  };

  /* ---------- PeerJS-configuratie ---------- */
  QK.peerOptions = function () {
    const opts = { debug: 1, config: { iceServers: [{ urls: "stun:stun.l.google.com:19302" }, { urls: "stun:stun1.l.google.com:19302" }] } };
    // Voor lokaal testen: ?server=localhost:9000
    const srv = new URLSearchParams(location.search).get("server");
    if (srv) {
      const [host, port] = srv.split(":");
      Object.assign(opts, { host, port: Number(port || 9000), path: "/", secure: location.protocol === "https:" && host !== "localhost" });
    }
    const extra = (window.QUIZ && window.QUIZ.instellingen && window.QUIZ.instellingen.iceServers) || null;
    if (extra) opts.config.iceServers = extra;
    return opts;
  };

  /* ---------- Vraagtypes ---------- */
  QK.TYPE_LABELS = {
    meerkeuze: "Meerkeuze",
    waarnietwaar: "Waar of niet waar",
    foto: "Fotovraag",
    open: "Open vraag",
    schatting: "Schatvraag",
    volgorde: "Volgorde",
    slider: "Slider",
    wie: "Wie van ons…?",
    onthulling: "Foto-onthulling",
  };
  QK.SHAPES = ["▲", "◆", "●", "■"];

  /** Normaliseer een vraag uit questions.js naar een intern formaat. */
  QK.prepQuestion = function (q, i, settings) {
    const out = Object.assign({}, q);
    out.index = i;
    out.tijd = Number(q.tijd || settings.standaardTijd || 20);
    out.label = QK.TYPE_LABELS[q.type] || q.type;
    const resolveJuist = (opts, j) => {
      if (typeof j === "number") return j;
      if (Array.isArray(j)) return resolveJuist(opts, j[0]);
      const k = opts.findIndex((o) => QK.normalize(o) === QK.normalize(j));
      return k < 0 ? 0 : k;
    };
    switch (q.type) {
      case "meerkeuze":
        out.kind = "mc";
        out.opties = (q.antwoorden || []).slice(0, 4);
        out.juistIdx = resolveJuist(out.opties, q.juist);
        break;
      case "waarnietwaar":
        out.kind = "mc";
        out.tf = true;
        out.opties = ["Waar", "Niet waar"];
        out.juistIdx = q.juist === false || String(q.juist).toLowerCase() === "niet waar" ? 1 : 0;
        break;
      case "foto":
      case "onthulling":
        if (Array.isArray(q.antwoorden) && q.antwoorden.length) {
          out.kind = "mc";
          out.opties = q.antwoorden.slice(0, 4);
          out.juistIdx = resolveJuist(out.opties, q.juist);
        } else {
          out.kind = "open";
          out.geaccepteerd = q.geaccepteerd || (q.juist ? [q.juist] : []);
        }
        break;
      case "open":
        out.kind = "open";
        out.geaccepteerd = q.geaccepteerd || (q.juist ? [q.juist] : []);
        break;
      case "schatting":
        out.kind = "number";
        out.juist = Number(q.juist);
        out.marge = Number(q.marge || Math.max(Math.abs(out.juist) * 0.5, 1));
        break;
      case "slider":
        out.kind = "slider";
        out.min = Number(q.min ?? 0);
        out.max = Number(q.max ?? 100);
        out.stap = Number(q.stap || 1);
        out.juist = Number(q.juist);
        out.marge = Number(q.marge || (out.max - out.min) * 0.25);
        break;
      case "volgorde":
        out.kind = "order";
        out.items = q.items || [];
        break;
      case "wie":
        out.kind = "vote";
        break;
      default:
        out.kind = "mc";
        out.opties = q.antwoorden || [];
        out.juistIdx = 0;
    }
    if (out.kind === "mc") {
      // Meerdere goede antwoorden: juist: [0, 2] of juist: "alle"
      if (String(q.juist).toLowerCase() === "alle") out.juistSet = out.opties.map((_, k) => k);
      else if (Array.isArray(q.juist)) out.juistSet = q.juist.map((j) => resolveJuist(out.opties, j));
      else out.juistSet = [out.juistIdx];
      out.juistIdx = out.juistSet[0];
    }
    // Foto-effect (alleen bij type "onthulling"): "wazig" | "zoom" | "puzzel" | "blokjes"
    if (q.type === "onthulling") out.effect = q.effect || "wazig";
    return out;
  };

  /* ---------- Open antwoorden: normaliseren + Levenshtein ---------- */
  const LIDWOORDEN = new Set(["de", "het", "een", "t", "n", "the", "a", "an", "der", "die", "das", "le", "la", "les"]);
  QK.normalize = function (s) {
    return String(s ?? "")
      .toLowerCase()
      .normalize("NFD")
      .replace(/[̀-ͯ]/g, "")
      .replace(/['’`´]/g, "")
      .replace(/[^a-z0-9]+/g, " ")
      .trim()
      .split(/\s+/)
      .filter((w) => w && !LIDWOORDEN.has(w))
      .join(" ");
  };
  QK.levenshtein = function (a, b) {
    if (a === b) return 0;
    if (!a.length) return b.length;
    if (!b.length) return a.length;
    let prev = Array.from({ length: b.length + 1 }, (_, i) => i);
    for (let i = 1; i <= a.length; i++) {
      const cur = [i];
      for (let j = 1; j <= b.length; j++) {
        cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
      }
      prev = cur;
    }
    return prev[b.length];
  };
  QK.tolerance = (len) => (len <= 3 ? 0 : len <= 6 ? 1 : len <= 10 ? 2 : 3);
  QK.matchOpen = function (answer, accepted) {
    const a = QK.normalize(answer);
    if (!a) return false;
    const aNoSpace = a.replace(/ /g, "");
    return (accepted || []).some((acc) => {
      const b = QK.normalize(acc);
      if (!b) return false;
      if (a === b) return true;
      const bNoSpace = b.replace(/ /g, "");
      return QK.levenshtein(aNoSpace, bNoSpace) <= QK.tolerance(bNoSpace.length);
    });
  };

  /* ---------- Geluid (Web Audio, geen bestanden nodig) ---------- */
  const Sound = (QK.sound = {
    ctx: null,
    master: null,
    enabled: true,
    musicNode: null,
    init() {
      if (this.ctx) {
        if (this.ctx.state === "suspended") this.ctx.resume();
        return;
      }
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return;
      this.ctx = new AC();
      this.master = this.ctx.createGain();
      this.master.gain.value = 0.55;
      // simpele "galm" via feedback-delay
      const delay = this.ctx.createDelay();
      delay.delayTime.value = 0.23;
      const fb = this.ctx.createGain();
      fb.gain.value = 0.28;
      const lp = this.ctx.createBiquadFilter();
      lp.type = "lowpass";
      lp.frequency.value = 2400;
      this.master.connect(this.ctx.destination);
      this.master.connect(delay);
      delay.connect(lp);
      lp.connect(fb);
      fb.connect(delay);
      lp.connect(this.ctx.destination);
    },
    setEnabled(on) {
      this.enabled = on;
      if (this.master) this.master.gain.setTargetAtTime(on ? 0.55 : 0, this.ctx.currentTime, 0.05);
    },
    tone(freq, { t = 0, dur = 0.6, type = "sine", vol = 0.25, attack = 0.005 } = {}) {
      if (!this.ctx || !this.enabled) return;
      const now = this.ctx.currentTime + t;
      const o = this.ctx.createOscillator();
      const g = this.ctx.createGain();
      o.type = type;
      o.frequency.value = freq;
      g.gain.setValueAtTime(0, now);
      g.gain.linearRampToValueAtTime(vol, now + attack);
      g.gain.exponentialRampToValueAtTime(0.0001, now + dur);
      o.connect(g);
      g.connect(this.master);
      o.start(now);
      o.stop(now + dur + 0.05);
    },
    bell(freq, t = 0, vol = 0.18, dur = 1.6) {
      this.tone(freq, { t, dur, vol });
      this.tone(freq * 2.01, { t, dur: dur * 0.5, vol: vol * 0.35 });
      this.tone(freq * 3.02, { t, dur: dur * 0.25, vol: vol * 0.15 });
    },
    noise(t = 0, dur = 0.08, vol = 0.15, freq = 1800) {
      if (!this.ctx || !this.enabled) return;
      const now = this.ctx.currentTime + t;
      const len = Math.floor(this.ctx.sampleRate * dur);
      const buf = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
      const d = buf.getChannelData(0);
      for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / len);
      const src = this.ctx.createBufferSource();
      src.buffer = buf;
      const f = this.ctx.createBiquadFilter();
      f.type = "bandpass";
      f.frequency.value = freq;
      const g = this.ctx.createGain();
      g.gain.value = vol;
      src.connect(f);
      f.connect(g);
      g.connect(this.master);
      src.start(now);
    },
    join() {
      const notes = [1318.5, 1568, 1760, 2093];
      this.bell(notes[QK.rand(notes.length)], 0, 0.12, 1.2);
    },
    tick(urgent) {
      this.tone(urgent ? 1400 : 1000, { dur: 0.06, type: "triangle", vol: urgent ? 0.18 : 0.1 });
    },
    whoosh() {
      this.noise(0, 0.45, 0.12, 900);
    },
    start() {
      [523.25, 659.25, 783.99].forEach((f, i) => this.bell(f, i * 0.09, 0.14));
    },
    timeUp() {
      this.tone(196, { dur: 1.4, type: "sine", vol: 0.35 });
      this.tone(98, { dur: 1.6, type: "sine", vol: 0.3 });
    },
    reveal() {
      [783.99, 987.77, 1174.66, 1567.98].forEach((f, i) => this.bell(f, i * 0.07, 0.12, 1.4));
    },
    drumroll(seconds = 2) {
      let t = 0,
        gap = 0.12;
      while (t < seconds) {
        this.noise(t, 0.06, 0.08 + (t / seconds) * 0.12, 300);
        t += gap;
        gap = Math.max(0.035, gap * 0.93);
      }
    },
    fanfare() {
      const seq = [523.25, 659.25, 783.99, 1046.5, 783.99, 1046.5];
      seq.forEach((f, i) => {
        this.tone(f, { t: i * 0.14, dur: 0.5, type: "triangle", vol: 0.16 });
        this.bell(f * 2, i * 0.14, 0.05);
      });
      this.tone(130.81, { t: 0.7, dur: 2, type: "sine", vol: 0.3 });
    },
    // Rustig muziekdoosje voor de lobby (eigen melodie, pentatonisch)
    startMusic(kind = "lobby") {
      this.stopMusic();
      if (!this.ctx) return;
      const lobby = [659.25, 783.99, 880, 1046.5, 880, 783.99, 659.25, 587.33, 523.25, 587.33, 659.25, 783.99, 659.25, 587.33, 523.25, 440];
      const think = [220, 0, 261.63, 0, 246.94, 0, 196, 0];
      const seq = kind === "lobby" ? lobby : think;
      const step = kind === "lobby" ? 0.42 : 0.5;
      let i = 0;
      const play = () => {
        if (!this.enabled) return;
        const f = seq[i % seq.length];
        if (f) {
          if (kind === "lobby") {
            this.bell(f, 0, 0.06, 1.5);
            if (i % 4 === 0) this.tone(f / 4, { dur: 1.6, vol: 0.07 });
          } else {
            this.tone(f, { dur: 0.35, type: "sine", vol: 0.07 });
            this.noise(0, 0.03, 0.03, 4000);
          }
        }
        i++;
      };
      play();
      this.musicNode = setInterval(play, step * 1000);
    },
    stopMusic() {
      if (this.musicNode) clearInterval(this.musicNode);
      this.musicNode = null;
    },
  });

  /* ---------- Sneeuw (lichtgewicht canvas) ---------- */
  QK.snow = function (canvas, density = 70) {
    const ctx = canvas.getContext("2d");
    let w, h, flakes;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    function resize() {
      w = canvas.clientWidth;
      h = canvas.clientHeight;
      canvas.width = w * dpr;
      canvas.height = h * dpr;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    }
    resize();
    window.addEventListener("resize", resize);
    const n = Math.round((density * (w * h)) / (1280 * 720));
    flakes = Array.from({ length: Math.max(20, Math.min(n, 160)) }, () => ({
      x: Math.random() * w,
      y: Math.random() * h,
      r: Math.random() * 1.8 + 0.4,
      s: Math.random() * 0.4 + 0.15,
      d: Math.random() * Math.PI * 2,
      o: Math.random() * 0.5 + 0.2,
    }));
    function frame() {
      ctx.clearRect(0, 0, w, h);
      for (const f of flakes) {
        f.y += f.s;
        f.d += 0.01;
        f.x += Math.sin(f.d) * 0.25;
        if (f.y > h + 5) {
          f.y = -5;
          f.x = Math.random() * w;
        }
        ctx.beginPath();
        ctx.fillStyle = `rgba(255,248,235,${f.o})`;
        ctx.arc(f.x, f.y, f.r, 0, Math.PI * 2);
        ctx.fill();
      }
      requestAnimationFrame(frame);
    }
    frame();
  };

  QK.confetti = function (opts = {}) {
    if (!window.confetti) return;
    const colors = ["#e3c27a", "#f6ecd6", "#c8344a", "#2e8b62", "#ffffff"];
    const end = Date.now() + (opts.duration || 3500);
    (function frame() {
      window.confetti({ particleCount: 5, angle: 60, spread: 70, origin: { x: 0, y: 0.75 }, colors, scalar: 1.1 });
      window.confetti({ particleCount: 5, angle: 120, spread: 70, origin: { x: 1, y: 0.75 }, colors, scalar: 1.1 });
      if (Date.now() < end) requestAnimationFrame(frame);
    })();
    window.confetti({ particleCount: 160, spread: 110, startVelocity: 45, origin: { y: 0.45 }, colors, scalar: 1.2 });
  };

  QK.wakeLock = async function () {
    try {
      if ("wakeLock" in navigator) {
        await navigator.wakeLock.request("screen");
      }
    } catch (e) {}
  };

  QK.toast = function (msg, ms = 3000) {
    let el = QK.$("#toast");
    if (!el) {
      el = document.createElement("div");
      el.id = "toast";
      document.body.appendChild(el);
    }
    el.textContent = msg;
    el.classList.add("show");
    clearTimeout(el._t);
    el._t = setTimeout(() => el.classList.remove("show"), ms);
  };

  /* Animeer een getal (voor scores) */
  QK.countUp = function (el, from, to, ms = 900) {
    const start = performance.now();
    function f(now) {
      const p = Math.min(1, (now - start) / ms);
      const e = 1 - Math.pow(1 - p, 3);
      el.textContent = Math.round(from + (to - from) * e).toLocaleString("nl-NL");
      if (p < 1) requestAnimationFrame(f);
    }
    requestAnimationFrame(f);
  };

  QK.PLAYER_COLORS = ["#c8344a", "#2f6fb5", "#d4a63c", "#2e8b62", "#8b5cc4", "#e0703a", "#2aa3a3", "#c4507e", "#6b8e23", "#b8860b", "#4682b4", "#a0522d"];
  QK.PLAYER_EMOJI = ["🦌", "⛄", "🎅", "🧦", "🍪", "🔔", "⭐", "🎁", "🕯️", "🦉", "🐧", "🧸", "🍷", "🌟", "🎄", "❄️", "🍊", "🥨", "🦊", "🐻"];
})();
