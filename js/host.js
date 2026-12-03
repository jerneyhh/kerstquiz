/* ==========================================================================
   HOST / TV-SCHERM — houdt de volledige spelstatus bij
   ========================================================================== */
(function () {
  const { $, $$, esc } = QK;
  const SAVE_KEY = "kerstquiz-host-v1";
  let QUIZ, S, QS;

  const G = {
    code: null,
    phase: "setup", // setup | connecting | lobby | intro | question | review | reveal | scoreboard | podium | final
    qi: -1,
    players: {}, // pid -> speler
    joinCounter: 0,
    answers: {}, // pid -> { value, t, auto, override }
    qStart: 0,
    deadline: 0,
    order: null, // gehusselde volgorde-items
    voteOptions: null,
    results: null,
    reviewGroups: null,
    prevRanks: {},
    podiumDone: false,
  };
  let peer = null;
  const conns = new Map(); // pid -> DataConnection
  let timerInt = null;
  let introTimeout = null;
  let autoEndTimeout = null;
  let lastTickSec = null;
  let soundOn = QK.store.get("kerstquiz-sound", true);
  let reconnectTries = 0;

  /* ------------------------------------------------------------------ */
  function boot() {
    QUIZ = window.QUIZ;
    S = Object.assign({ standaardTijd: 20, tussenstandElke: 5, aftellen: 4, publiekeUrl: "" }, QUIZ.instellingen || {});
    QS = QUIZ.vragen.map((q, i) => QK.prepQuestion(q, i, S));
    QK.sound.enabled = soundOn;
    renderShell();
    renderSetup();
    bindKeys();
  }

  function renderShell() {
    $("#app").innerHTML = `
      <div class="tv">
        <header class="tv-top">
          <div class="brand"><span class="brand-mark">✦</span> ${esc(QUIZ.titel)}</div>
          <div class="tv-top-right" id="topRight"></div>
        </header>
        <section class="stage" id="stage"></section>
        <footer class="tv-bottom" id="bottom"></footer>
        <div class="host-controls" id="controls">
          <button class="hc-btn" data-act="next" title="Volgende (spatie)"><span>Volgende</span><kbd>spatie</kbd></button>
          <button class="hc-btn icon" data-act="sound" title="Geluid (M)" id="btnSound"></button>
          <button class="hc-btn icon" data-act="fs" title="Volledig scherm (F)">⛶</button>
          <button class="hc-btn icon" data-act="menu" title="Menu">⋯</button>
        </div>
        <div class="credit">a Sakusei Studio production</div>
      </div>`;
    $("#controls").addEventListener("click", (e) => {
      const b = e.target.closest("[data-act]");
      if (!b) return;
      const a = b.dataset.act;
      if (a === "next") next();
      if (a === "sound") toggleSound();
      if (a === "fs") toggleFullscreen();
      if (a === "menu") openMenu();
    });
    updateSoundBtn();
    // Bedieningsknoppen verbergen bij inactiviteit
    let hideT;
    const show = () => {
      document.body.classList.remove("idle");
      clearTimeout(hideT);
      hideT = setTimeout(() => document.body.classList.add("idle"), 2600);
    };
    window.addEventListener("mousemove", show);
    show();
  }

  function bindKeys() {
    window.addEventListener("keydown", (e) => {
      if (e.target.matches("input, textarea")) return;
      if (e.code === "Space" || e.key === "Enter" || e.key === "ArrowRight") {
        e.preventDefault();
        next();
      } else if (e.key === "f" || e.key === "F") toggleFullscreen();
      else if (e.key === "m" || e.key === "M") toggleSound();
      else if (e.key === "Escape") closeMenu();
    });
  }

  function toggleSound() {
    soundOn = !soundOn;
    QK.sound.init();
    QK.sound.setEnabled(soundOn);
    if (soundOn && G.phase === "lobby") QK.sound.startMusic("lobby");
    if (!soundOn) QK.sound.stopMusic();
    QK.store.set("kerstquiz-sound", soundOn);
    updateSoundBtn();
    QK.toast(soundOn ? "Geluid aan" : "Geluid uit", 1200);
  }
  function updateSoundBtn() {
    const b = $("#btnSound");
    if (b) b.textContent = soundOn ? "♪" : "♪̸";
    if (b) b.classList.toggle("off", !soundOn);
  }
  function toggleFullscreen() {
    if (!document.fullscreenElement) document.documentElement.requestFullscreen?.().catch(() => {});
    else document.exitFullscreen?.();
  }

  function openMenu() {
    closeMenu();
    const m = document.createElement("div");
    m.className = "menu-overlay";
    m.id = "menu";
    const players = sortedPlayers();
    m.innerHTML = `
      <div class="menu-card">
        <div class="menu-head"><h3>Quizmaster-menu</h3><button class="link" data-m="close">Sluiten ✕</button></div>
        <div class="menu-section">
          <div class="menu-label">Spelers (${players.length}) — klik om te verwijderen</div>
          <div class="menu-players">${players
            .map((p) => `<button class="mp ${p.online ? "" : "offline"}" data-pid="${p.pid}">${p.emoji} ${esc(p.name)} <small>${p.score}</small></button>`)
            .join("") || "<em>Nog geen spelers</em>"}</div>
        </div>
        <div class="menu-section menu-actions">
          ${G.qi >= 0 && G.phase !== "final" ? `<button class="btn ghost" data-m="skip">Vraag overslaan</button>` : ""}
          ${G.phase !== "lobby" && G.phase !== "setup" ? `<button class="btn ghost" data-m="final">Direct naar de finale</button>` : ""}
          <button class="btn ghost danger" data-m="reset">Nieuw spel (alles wissen)</button>
        </div>
        <p class="menu-keys"><kbd>spatie</kbd> volgende · <kbd>F</kbd> volledig scherm · <kbd>M</kbd> geluid · <kbd>Esc</kbd> sluiten</p>
      </div>`;
    document.body.appendChild(m);
    m.addEventListener("click", (e) => {
      if (e.target === m) return closeMenu();
      const pb = e.target.closest("[data-pid]");
      if (pb) {
        const p = G.players[pb.dataset.pid];
        if (p && confirm(`${p.name} verwijderen uit het spel?`)) kick(p.pid);
        openMenu();
        return;
      }
      const a = e.target.closest("[data-m]")?.dataset.m;
      if (a === "close") closeMenu();
      if (a === "skip") {
        closeMenu();
        skipQuestion();
      }
      if (a === "final") {
        closeMenu();
        clearTimers();
        goPodium();
      }
      if (a === "reset" && confirm("Weet je het zeker? Alle scores worden gewist.")) {
        QK.store.del(SAVE_KEY);
        location.reload();
      }
    });
  }
  function closeMenu() {
    $("#menu")?.remove();
  }

  /* ------------------------------------------------------------------ */
  /* Opslaan / hervatten                                                  */
  function save() {
    const players = {};
    for (const [pid, p] of Object.entries(G.players)) players[pid] = Object.assign({}, p, { online: false });
    QK.store.set(SAVE_KEY, {
      code: G.code,
      qi: G.qi,
      phase: G.phase,
      players,
      joinCounter: G.joinCounter,
      savedAt: Date.now(),
      nQuestions: QS.length,
    });
  }

  function renderSetup() {
    G.phase = "setup";
    const saved = QK.store.get(SAVE_KEY);
    const canResume = saved && saved.code && Date.now() - saved.savedAt < 1000 * 60 * 60 * 18 && Object.keys(saved.players || {}).length;
    const counts = {};
    QS.forEach((q) => (counts[q.label] = (counts[q.label] || 0) + 1));
    $("#topRight").innerHTML = "";
    $("#bottom").innerHTML = "";
    $(".tv").dataset.stage = "stage-setup";
    $("#stage").innerHTML = `
      <div class="setup fade-up">
        <div class="eyebrow">${esc(QUIZ.ondertitel || "")}</div>
        <h1 class="display">${esc(QUIZ.titel)}</h1>
        <p class="setup-meta">${QS.length} vragen · ${Object.entries(counts)
          .map(([k, v]) => `${v}× ${esc(k.toLowerCase())}`)
          .join(" · ")}</p>
        <div class="setup-actions">
          <button class="btn gold big" id="btnNew">Nieuw spel starten</button>
          ${
            canResume
              ? `<button class="btn ghost big" id="btnResume">Hervat spel <small>code ${esc(saved.code)} · ${
                  saved.qi >= 0 ? `na vraag ${saved.qi + 1}` : "lobby"
                } · ${Object.keys(saved.players).length} spelers</small></button>`
              : ""
          }
        </div>
        <p class="setup-hint">Tip: zet de laptop op hetzelfde wifi-netwerk als de spelers, druk op <kbd>F</kbd> voor volledig scherm.</p>
        <div class="status" id="status"></div>
      </div>`;
    $("#btnNew").onclick = () => {
      QK.sound.init();
      QK.store.del(SAVE_KEY);
      startPeer(QK.makeCode(), false);
    };
    if (canResume)
      $("#btnResume").onclick = () => {
        QK.sound.init();
        G.players = saved.players;
        G.joinCounter = saved.joinCounter || 0;
        let qi = saved.qi;
        if (["intro", "question", "review"].includes(saved.phase)) qi = qi - 1; // vraag opnieuw spelen
        G.qi = qi;
        startPeer(saved.code, true);
      };
  }

  function setStatus(msg, isErr) {
    const s = $("#status");
    if (s) {
      s.textContent = msg;
      s.classList.toggle("err", !!isErr);
    }
  }

  /* ------------------------------------------------------------------ */
  /* PeerJS                                                               */
  function startPeer(code, resume) {
    G.code = code;
    G.phase = "connecting";
    setStatus("Verbinden met de server…");
    if (peer) {
      try {
        peer.destroy();
      } catch (e) {}
    }
    peer = new Peer(QK.ID_PREFIX + code, QK.peerOptions());
    peer.on("open", () => {
      reconnectTries = 0;
      QK.wakeLock();
      if (G.phase === "connecting") {
        if (resume && G.qi >= 0) {
          G.phase = "scoreboard";
          G.prevRanks = ranks();
          renderScoreboard(true);
          broadcast();
        } else {
          goLobby();
        }
      }
    });
    peer.on("connection", handleConn);
    peer.on("disconnected", () => {
      if (peer.destroyed) return;
      QK.toast("Verbinding met server kwijt — opnieuw verbinden…");
      setTimeout(() => {
        try {
          if (!peer.destroyed) peer.reconnect();
        } catch (e) {}
      }, 1500);
    });
    peer.on("error", (err) => {
      console.warn("Peer error", err.type, err);
      if (err.type === "unavailable-id") {
        if (G.phase === "connecting" && !resume) {
          startPeer(QK.makeCode(), false);
        } else if (reconnectTries++ < 20) {
          setStatus(`Code ${code} wordt nog vrijgegeven door de server… opnieuw proberen (${reconnectTries})`);
          setTimeout(() => startPeer(code, resume), 3000);
        } else {
          setStatus("Deze code is niet beschikbaar. Start een nieuw spel.", true);
        }
      } else if (["network", "server-error", "socket-error", "socket-closed"].includes(err.type)) {
        if (G.phase === "connecting") setStatus("Geen verbinding met de PeerJS-server. Check het internet — opnieuw proberen…", true);
        else QK.toast("Netwerkprobleem — opnieuw verbinden…");
        setTimeout(() => {
          if (peer.destroyed || peer.disconnected) startPeer(code, resume || G.phase !== "connecting");
        }, 3000);
      } else if (err.type === "browser-incompatible") {
        setStatus("Deze browser ondersteunt geen WebRTC. Gebruik Chrome, Edge, Safari of Firefox.", true);
      }
    });
  }

  function handleConn(conn) {
    conn.on("data", (msg) => {
      try {
        onMessage(conn, msg);
      } catch (e) {
        console.error(e);
      }
    });
    conn.on("close", () => onClose(conn));
    conn.on("error", () => onClose(conn));
  }

  function send(pid, msg) {
    const c = conns.get(pid);
    if (c && c.open) {
      try {
        c.send(msg);
      } catch (e) {}
    }
  }

  function onClose(conn) {
    const pid = conn._pid;
    if (!pid || conns.get(pid) !== conn) return;
    conns.delete(pid);
    const p = G.players[pid];
    if (p) {
      p.online = false;
      refreshLive();
    }
  }

  function onMessage(conn, msg) {
    if (!msg || typeof msg !== "object") return;
    if (msg.t === "hello") return onHello(conn, msg);
    const pid = conn._pid;
    if (!pid || !G.players[pid]) return;
    if (msg.t === "answer") return onAnswer(pid, msg);
    if (msg.t === "leave") {
      if (G.phase === "lobby") {
        removePlayer(pid);
      }
    }
  }

  function onHello(conn, msg) {
    const name = String(msg.name || "")
      .replace(/\s+/g, " ")
      .trim()
      .slice(0, 16);
    const pid = String(msg.pid || "").slice(0, 40);
    if (!pid) return;
    let p = G.players[pid];
    if (!p) {
      if (!name) return conn.send({ t: "reject", reason: "Vul een naam in." });
      const taken = Object.values(G.players).some((o) => o.name.toLowerCase() === name.toLowerCase());
      if (taken) {
        conn.send({ t: "reject", reason: `De naam “${name}” is al bezet. Kies een andere.` });
        setTimeout(() => conn.close(), 500);
        return;
      }
      const n = G.joinCounter++;
      p = G.players[pid] = {
        pid,
        name,
        emoji: QK.PLAYER_EMOJI[n % QK.PLAYER_EMOJI.length],
        color: QK.PLAYER_COLORS[n % QK.PLAYER_COLORS.length],
        score: 0,
        streak: 0,
        bestStreak: 0,
        correctCount: 0,
        lastPoints: 0,
        joinOrder: n,
        online: true,
        isNew: true,
      };
      QK.sound.join();
    }
    const old = conns.get(pid);
    if (old && old !== conn) {
      old._pid = null;
      try {
        old.close();
      } catch (e) {}
    }
    conn._pid = pid;
    conns.set(pid, conn);
    p.online = true;
    conn.send({ t: "welcome", pid, name: p.name, emoji: p.emoji, color: p.color, code: G.code });
    sendView(pid);
    save();
    if (G.phase === "lobby") renderLobbyPlayers();
    else refreshLive();
  }

  function kick(pid) {
    send(pid, { t: "kicked" });
    const c = conns.get(pid);
    setTimeout(() => {
      try {
        c && c.close();
      } catch (e) {}
    }, 300);
    removePlayer(pid);
  }
  function removePlayer(pid) {
    conns.delete(pid);
    delete G.players[pid];
    delete G.answers[pid];
    save();
    if (G.phase === "lobby") renderLobbyPlayers();
    else refreshLive();
    checkAllAnswered();
  }

  /* ------------------------------------------------------------------ */
  /* Spelers / ranglijst                                                  */
  function sortedPlayers() {
    return Object.values(G.players).sort((a, b) => b.score - a.score || a.joinOrder - b.joinOrder);
  }
  function ranks() {
    const r = {};
    let last = null,
      lastRank = 0;
    sortedPlayers().forEach((p, i) => {
      if (p.score !== last) {
        lastRank = i + 1;
        last = p.score;
      }
      r[p.pid] = lastRank;
    });
    return r;
  }
  function eligiblePids() {
    return Object.values(G.players)
      .filter((p) => p.online || G.answers[p.pid])
      .map((p) => p.pid);
  }

  /* ------------------------------------------------------------------ */
  /* Speler-weergave                                                      */
  function publicQuestion(q) {
    const pq = {
      kind: q.kind,
      type: q.type,
      label: q.label,
      vraag: q.vraag,
      dubbel: !!q.dubbel,
      tijd: q.tijd,
      ronde: roundInfo(q.index),
    };
    if (q.kind === "mc") {
      pq.opties = q.opties;
      pq.tf = !!q.tf;
    }
    if (q.kind === "number") pq.eenheid = q.eenheid || "";
    if (q.kind === "slider") Object.assign(pq, { min: q.min, max: q.max, stap: q.stap, eenheid: q.eenheid || "" });
    if (q.kind === "order") {
      pq.items = G.order.map((id) => ({ id, text: q.items[id] }));
      pq.labelBoven = q.labelBoven || "Eerst";
      pq.labelOnder = q.labelOnder || "Laatst";
    }
    if (q.kind === "vote") pq.players = G.voteOptions;
    return pq;
  }

  function answerText(q, value) {
    if (value === undefined || value === null) return "";
    switch (q.kind) {
      case "mc":
        return q.opties[value];
      case "open":
        return String(value);
      case "number":
      case "slider":
        return QK.fmtNum(value) + (q.eenheid ? " " + q.eenheid : "");
      case "order":
        return value.map((id) => q.items[id]).join(" → ");
      case "vote":
        return G.players[value]?.name || (G.voteOptions || []).find((o) => o.pid === value)?.name || "?";
    }
    return String(value);
  }
  function correctText(q) {
    switch (q.kind) {
      case "mc":
        return q.juistSet.map((k) => q.opties[k]).join(" / ");
      case "open":
        return (q.geaccepteerd || [])[0] || "";
      case "number":
      case "slider":
        return QK.fmtNum(q.juist) + (q.eenheid ? " " + q.eenheid : "");
      case "order":
        return q.items.join(" → ");
    }
    return "";
  }

  function viewFor(pid) {
    const p = G.players[pid];
    if (!p) return null;
    const r = ranks();
    const n = Object.keys(G.players).length;
    const q = QS[G.qi];
    const v = {
      t: "view",
      phase: G.phase,
      qi: G.qi,
      total: QS.length,
      title: QUIZ.titel,
      me: { name: p.name, emoji: p.emoji, color: p.color, score: p.score, rank: r[pid], streak: p.streak, n },
    };
    if (G.phase === "connecting") v.phase = "lobby";
    if ((G.phase === "intro" || G.phase === "question") && q) {
      v.q = publicQuestion(q);
      const a = G.answers[pid];
      v.answered = !!a;
      if (a) v.myAnswer = answerText(q, a.value);
      if (G.phase === "question") v.remaining = Math.max(0, G.deadline - Date.now());
    }
    if (G.phase === "review" && q) {
      v.q = { label: q.label, vraag: q.vraag };
      const a = G.answers[pid];
      if (a) v.myAnswer = answerText(q, a.value);
    }
    if (G.phase === "reveal" && q && G.results) {
      const res = G.results.per[pid] || { answered: false, points: 0 };
      v.q = { label: q.label, vraag: q.vraag, kind: q.kind };
      v.result = Object.assign({}, res, {
        correctText: correctText(q),
        myAnswer: G.answers[pid] ? answerText(q, G.answers[pid].value) : "",
        prevRank: G.prevRanks[pid],
      });
      if (q.kind === "vote") {
        v.result.winners = G.results.winners.map((w) => G.players[w]?.name || "?");
        v.result.votesForMe = G.results.tally[pid] || 0;
      }
    }
    if (["scoreboard", "podium", "final"].includes(G.phase)) {
      const sp = sortedPlayers();
      const idx = sp.findIndex((x) => x.pid === pid);
      v.ahead = idx > 0 ? sp[idx - 1].score - p.score : 0;
      v.correctCount = p.correctCount;
      v.bestStreak = p.bestStreak;
      v.prevRank = G.prevRanks[pid];
    }
    return v;
  }
  function sendView(pid) {
    const v = viewFor(pid);
    if (v) send(pid, v);
  }
  function broadcast() {
    for (const pid of conns.keys()) sendView(pid);
  }

  /* ------------------------------------------------------------------ */
  /* Flow                                                                 */
  function clearTimers() {
    clearInterval(timerInt);
    clearTimeout(introTimeout);
    clearTimeout(autoEndTimeout);
    timerInt = introTimeout = autoEndTimeout = null;
  }

  function next() {
    closeMenu();
    QK.sound.init();
    switch (G.phase) {
      case "lobby":
        if (Object.keys(G.players).length === 0) return QK.toast("Wacht tot er spelers zijn ingelogd");
        QK.sound.stopMusic();
        QK.sound.start();
        startQuestion(0);
        break;
      case "intro":
        openAnswers();
        break;
      case "question":
        endQuestion();
        break;
      case "review":
        finalize();
        break;
      case "reveal": {
        const done = G.qi + 1;
        if (done >= QS.length) goPodium();
        else if (scoreboardAfter(G.qi)) goScoreboard();
        else startQuestion(G.qi + 1);
        break;
      }
      case "scoreboard":
        if (G.qi + 1 >= QS.length) goPodium();
        else startQuestion(G.qi + 1);
        break;
      case "podium":
        if (G.podiumDone) goFinal();
        break;
    }
  }

  function scoreboardAfter(i) {
    if (QS.some((q) => q.tussenstand)) return !!(QS[i] && QS[i].tussenstand);
    return S.tussenstandElke > 0 && (i + 1) % S.tussenstandElke === 0;
  }
  function roundInfo(i) {
    if (!QS[i] || !QS[i].ronde) return null;
    return { n: QS.slice(0, i + 1).filter((q) => q.ronde).length, naam: QS[i].ronde };
  }

  function skipQuestion() {
    if (G.qi < 0) return;
    clearTimers();
    if (["intro", "question", "review"].includes(G.phase)) {
      G.answers = {};
      if (G.qi + 1 >= QS.length) goPodium();
      else startQuestion(G.qi + 1);
    } else if (G.phase === "reveal" || G.phase === "scoreboard") {
      if (G.qi + 2 > QS.length - 1) goPodium();
      else startQuestion(G.qi + 2);
    }
  }

  function goLobby() {
    G.phase = "lobby";
    clearTimers();
    renderLobby();
    QK.sound.startMusic("lobby");
    broadcast();
    save();
  }

  function startQuestion(i) {
    clearTimers();
    QK.sound.stopMusic();
    G.qi = i;
    G.answers = {};
    G.results = null;
    G.reviewGroups = null;
    const q = QS[i];
    if (q.kind === "order") {
      const ids = q.items.map((_, k) => k);
      let sh = QK.shuffle(ids);
      let guard = 0;
      while (sh.every((v, k) => v === k) && ids.length > 1 && guard++ < 10) sh = QK.shuffle(ids);
      G.order = sh;
    }
    if (q.kind === "vote") {
      G.voteOptions = Object.values(G.players)
        .sort((a, b) => a.name.localeCompare(b.name, "nl"))
        .map((p) => ({ pid: p.pid, name: p.name, emoji: p.emoji, color: p.color }));
    }
    G.phase = "intro";
    renderIntro();
    QK.sound.whoosh();
    broadcast();
    save();
    preloadNextImage(i);
    introTimeout = setTimeout(openAnswers, Math.max(1, S.aftellen) * 1000);
  }

  function preloadNextImage(i) {
    [QS[i], QS[i + 1]].forEach((q) => {
      if (q && q.afbeelding) {
        const im = new Image();
        im.src = q.afbeelding;
      }
    });
  }

  function openAnswers() {
    if (G.phase !== "intro") return;
    clearTimeout(introTimeout);
    const q = QS[G.qi];
    G.phase = "question";
    G.qStart = Date.now();
    G.deadline = G.qStart + q.tijd * 1000;
    lastTickSec = null;
    renderQuestion();
    QK.sound.startMusic("think");
    broadcast();
    timerInt = setInterval(tickTimer, 100);
  }

  function tickTimer() {
    const rem = G.deadline - Date.now();
    const q = QS[G.qi];
    const secs = Math.ceil(rem / 1000);
    const ring = $("#timerRing");
    if (ring) {
      const frac = Math.max(0, rem / (q.tijd * 1000));
      ring.style.setProperty("--p", frac);
      $("#timerNum").textContent = Math.max(0, secs);
      ring.classList.toggle("urgent", secs <= 5);
    }
    if (secs <= 5 && secs > 0 && secs !== lastTickSec) {
      lastTickSec = secs;
      QK.sound.tick(secs <= 3);
    }
    if (rem <= 0) endQuestion();
  }

  function onAnswer(pid, msg) {
    if (G.phase !== "question" || msg.qi !== G.qi || G.answers[pid]) return sendView(pid);
    const q = QS[G.qi];
    let v = msg.value;
    switch (q.kind) {
      case "mc":
        v = Number(v);
        if (!(v >= 0 && v < q.opties.length)) return;
        break;
      case "open":
        v = String(v || "").trim().slice(0, 80);
        if (!v) return;
        break;
      case "number":
      case "slider":
        v = Number(v);
        if (!isFinite(v)) return;
        if (q.kind === "slider") v = Math.min(q.max, Math.max(q.min, v));
        break;
      case "order":
        if (!Array.isArray(v) || v.length !== q.items.length) return;
        v = v.map(Number);
        if (new Set(v).size !== q.items.length) return;
        break;
      case "vote":
        v = String(v);
        if (!(G.voteOptions || []).some((o) => o.pid === v)) return;
        break;
    }
    G.answers[pid] = { value: v, t: Date.now() - G.qStart };
    QK.sound.tone(880 + QK.rand(6) * 110, { dur: 0.12, type: "sine", vol: 0.06 });
    sendView(pid);
    refreshLive();
    checkAllAnswered();
  }

  function checkAllAnswered() {
    if (G.phase !== "question") return;
    const el = eligiblePids();
    if (el.length && el.every((pid) => G.answers[pid])) {
      clearTimeout(autoEndTimeout);
      autoEndTimeout = setTimeout(() => G.phase === "question" && endQuestion(), 900);
    }
  }

  function endQuestion() {
    if (G.phase !== "question") return;
    clearTimers();
    QK.sound.stopMusic();
    QK.sound.timeUp();
    const q = QS[G.qi];
    if (q.kind === "open") {
      buildReview();
      G.phase = "review";
      renderReview();
      broadcast();
      save();
    } else {
      finalize();
    }
  }

  /* ---------- Controle van open antwoorden ---------- */
  function buildReview() {
    const q = QS[G.qi];
    const groups = new Map();
    for (const [pid, a] of Object.entries(G.answers)) {
      a.auto = QK.matchOpen(a.value, q.geaccepteerd);
      const key = QK.normalize(a.value) || a.value.toLowerCase();
      if (!groups.has(key)) groups.set(key, { key, text: a.value, pids: [], correct: a.auto });
      groups.get(key).pids.push(pid);
    }
    G.reviewGroups = Array.from(groups.values()).sort((a, b) => b.correct - a.correct || b.pids.length - a.pids.length);
  }

  function toggleGroup(i) {
    const g = G.reviewGroups[i];
    g.correct = !g.correct;
    g.pids.forEach((pid) => G.answers[pid] && (G.answers[pid].override = g.correct));
    QK.sound.tone(g.correct ? 1046 : 392, { dur: 0.15, type: "triangle", vol: 0.1 });
    renderReview();
  }

  /* ---------- Punten ---------- */
  function finalize() {
    clearTimers();
    const q = QS[G.qi];
    const T = q.tijd * 1000;
    const mult = q.dubbel ? 2 : 1;
    G.prevRanks = ranks();
    const per = {};
    const extra = {};

    if (q.kind === "vote") {
      const tally = {};
      Object.values(G.answers).forEach((a) => (tally[a.value] = (tally[a.value] || 0) + 1));
      const max = Math.max(0, ...Object.values(tally));
      const winners = max > 0 ? Object.keys(tally).filter((k) => tally[k] === max) : [];
      extra.tally = tally;
      extra.winners = winners;
      for (const p of Object.values(G.players)) {
        const a = G.answers[p.pid];
        const withMajority = !!a && winners.includes(a.value);
        const pts = withMajority ? 250 * mult : 0;
        per[p.pid] = { answered: !!a, correct: null, majority: withMajority, points: pts, streak: p.streak };
        p.score += pts;
        p.lastPoints = pts;
      }
    } else {
      for (const p of Object.values(G.players)) {
        const a = G.answers[p.pid];
        const res = { answered: !!a, correct: false, points: 0, base: 0, speed: 0, streakBonus: 0 };
        if (a) {
          const sf = Math.max(0, 1 - a.t / T);
          if (q.kind === "mc") res.correct = q.juistSet.includes(a.value);
          if (q.kind === "open") res.correct = a.override !== undefined ? a.override : a.auto;
          if (q.kind === "mc" || q.kind === "open") {
            if (res.correct) {
              if (q.type === "onthulling") {
                res.base = 200;
                res.speed = Math.round(800 * sf);
              } else {
                res.base = 500;
                res.speed = Math.round(500 * sf);
              }
            }
          }
          if (q.kind === "order") {
            const k = a.value.filter((id, pos) => id === pos).length;
            res.positions = k;
            res.correct = k === q.items.length;
            if (res.correct) {
              res.base = 500;
              res.speed = Math.round(500 * sf);
            } else {
              res.base = Math.round((400 * k) / q.items.length);
            }
          }
          if (q.kind === "number" || q.kind === "slider") {
            const err = Math.abs(a.value - q.juist);
            res.err = err;
            const acc = Math.max(0, 1 - err / q.marge);
            res.base = Math.round(1000 * acc);
            res.correct = err <= q.marge * 0.15;
          }
        }
        if (res.correct) {
          p.streak++;
          p.correctCount++;
          p.bestStreak = Math.max(p.bestStreak, p.streak);
          if (p.streak >= 2) res.streakBonus = Math.min(p.streak - 1, 5) * 100;
        } else {
          p.streak = 0;
        }
        res.points = Math.round((res.base + res.speed + res.streakBonus) * mult);
        res.streak = p.streak;
        p.score += res.points;
        p.lastPoints = res.points;
        per[p.pid] = res;
      }
    }

    // Verdeling
    if (q.kind === "mc") {
      extra.counts = q.opties.map(() => 0);
      Object.values(G.answers).forEach((a) => extra.counts[a.value]++);
    }
    if (q.kind === "number" || q.kind === "slider") {
      extra.ranked = Object.entries(G.answers)
        .map(([pid, a]) => ({ pid, value: a.value, err: Math.abs(a.value - q.juist), t: a.t }))
        .sort((a, b) => a.err - b.err || a.t - b.t);
    }
    if (q.kind === "order") {
      extra.perfect = Object.values(per).filter((r) => r.correct).length;
    }

    const newRanks = ranks();
    for (const pid of Object.keys(per)) per[pid].rank = newRanks[pid];
    G.results = Object.assign({ per }, extra);
    G.phase = "reveal";
    renderReveal();
    QK.sound.reveal();
    broadcast();
    save();
  }

  function goScoreboard() {
    G.phase = "scoreboard";
    renderScoreboard(false);
    QK.sound.whoosh();
    broadcast();
    save();
  }

  function goPodium() {
    clearTimers();
    G.phase = "podium";
    G.podiumDone = false;
    G.prevRanks = ranks();
    renderPodium();
    broadcast();
    save();
  }

  function goFinal() {
    G.phase = "final";
    renderFinal();
    broadcast();
    save();
  }

  /* ------------------------------------------------------------------ */
  /* Rendering                                                            */
  function joinUrl() {
    let base = S.publiekeUrl || location.origin + location.pathname;
    const u = new URL(base, location.href);
    u.search = "";
    u.searchParams.set("join", G.code);
    const srv = new URLSearchParams(location.search).get("server");
    if (srv) u.searchParams.set("server", srv);
    return u.toString();
  }
  function prettyUrl() {
    const u = new URL(S.publiekeUrl || location.origin + location.pathname, location.href);
    return (u.host + u.pathname).replace(/\/index\.html$/, "/").replace(/\/$/, "");
  }

  function topInfo() {
    const q = QS[G.qi];
    $("#topRight").innerHTML =
      G.qi >= 0 && q
        ? `<span class="pill">Vraag <b>${G.qi + 1}</b> / ${QS.length}</span><span class="pill code">meedoen: <b>${esc(G.code)}</b></span>`
        : `<span class="pill code">code <b>${esc(G.code)}</b></span>`;
  }

  function stage(html, cls = "") {
    clearFx();
    const st = $("#stage");
    st.className = "stage " + cls;
    $(".tv").dataset.stage = cls;
    st.innerHTML = html;
  }

  /* ---------- Lobby ---------- */
  function renderLobby() {
    topInfo();
    const url = joinUrl();
    let qrSvg = "";
    try {
      const qr = qrcode(0, "M");
      qr.addData(url);
      qr.make();
      qrSvg = qr.createSvgTag({ cellSize: 8, margin: 0, scalable: true });
    } catch (e) {
      qrSvg = "<p>QR mislukt</p>";
    }
    stage(
      `
      <div class="lobby">
        <div class="lobby-left fade-up">
          <div class="eyebrow">${esc(QUIZ.ondertitel || "")}</div>
          <h1 class="display">${esc(QUIZ.titel)}</h1>
          <div class="join-steps">
            <div class="join-step"><span class="n">1</span>Scan de QR-code of ga naar <b class="url">${esc(prettyUrl())}</b></div>
            <div class="join-step"><span class="n">2</span>Vul de code in en kies je naam</div>
          </div>
          <div class="code-big" aria-label="Gamecode">${G.code
            .split("")
            .map((c, i) => `<span style="animation-delay:${0.15 + i * 0.08}s">${c}</span>`)
            .join("")}</div>
        </div>
        <div class="lobby-right fade-up" style="animation-delay:.15s">
          <div class="qr-card"><div class="qr">${qrSvg}</div><div class="qr-cap">Scan om mee te doen</div></div>
        </div>
      </div>
      <div class="lobby-players">
        <div class="lp-head"><span id="lpCount">0 spelers</span><span class="lp-hint">De quizmaster start met <kbd>spatie</kbd></span></div>
        <div class="lp-grid" id="lpGrid"></div>
      </div>`,
      "stage-lobby"
    );
    $("#bottom").innerHTML = "";
    renderLobbyPlayers();
  }

  function renderLobbyPlayers() {
    const grid = $("#lpGrid");
    if (!grid) return;
    const players = Object.values(G.players).sort((a, b) => a.joinOrder - b.joinOrder);
    $("#lpCount").textContent = players.length === 1 ? "1 speler" : `${players.length} spelers`;
    const existing = new Set($$(".lp-chip", grid).map((c) => c.dataset.pid));
    // verwijder weg-gegane spelers
    $$(".lp-chip", grid).forEach((c) => {
      if (!G.players[c.dataset.pid]) c.remove();
    });
    players.forEach((p) => {
      let chip = grid.querySelector(`[data-pid="${p.pid}"]`);
      if (!chip) {
        chip = document.createElement("div");
        chip.className = "lp-chip" + (existing.size ? " pop" : " pop");
        chip.dataset.pid = p.pid;
        chip.style.setProperty("--c", p.color);
        chip.innerHTML = `<span class="em">${p.emoji}</span><span class="nm">${esc(p.name)}</span>`;
        chip.title = "Klik om te verwijderen";
        chip.onclick = () => {
          if (confirm(`${p.name} verwijderen?`)) kick(p.pid);
        };
        grid.appendChild(chip);
      }
      chip.classList.toggle("offline", !p.online);
    });
    if (!players.length && !$(".lp-empty", grid)) grid.innerHTML = `<div class="lp-empty">Wachten op de eerste speler…</div>`;
    if (players.length) $(".lp-empty", grid)?.remove();
  }

  /* ---------- Intro ---------- */
  function badge(q) {
    return q.dubbel ? `<span class="badge-double">✦ Dubbele punten ✦</span>` : "";
  }
  function renderIntro() {
    topInfo();
    const q = QS[G.qi];
    stage(
      `
      <div class="intro">
        ${roundInfo(G.qi) ? `<div class="intro-round"><span>Ronde ${roundInfo(G.qi).n}</span>${esc(roundInfo(G.qi).naam)}</div>` : ""}
        <div class="intro-num">${String(G.qi + 1).padStart(2, "0")}</div>
        <div class="intro-type">${esc(q.label)}</div>
        ${badge(q)}
        <h1 class="intro-q">${esc(q.vraag)}</h1>
        <div class="intro-bar"><i style="animation-duration:${S.aftellen}s"></i></div>
      </div>`,
      "stage-intro"
    );
    $("#bottom").innerHTML = "";
  }

  /* ---------- Vraag ---------- */
  function mediaHtml(q, forReveal) {
    if (q.afbeelding) {
      const fx = q.type === "onthulling" && !forReveal ? q.effect : "";
      const src = esc(q.afbeelding);
      const focus = Array.isArray(q.zoomOp) ? q.zoomOp : [50, 40];
      const style = fx ? `style="--dur:${Math.min(q.tijd * 0.92, Number(q.effectTijd) || q.tijd * 0.92)}s;--fx:${focus[0]}%;--fy:${focus[1]}%"` : "";
      const inner =
        fx === "puzzel" || fx === "blokjes"
          ? `<div class="fx-frame" id="fxFrame"></div>`
          : `<img class="q-media-img" src="${src}" alt="" onerror="this.closest('.q-media').remove()">`;
      return `<div class="q-media ${fx ? "fx-" + fx : ""}" ${style}><img class="q-media-bg" src="${src}" alt=""><div class="q-media-inner">${inner}</div></div>`;
    }
    if (q.emoji) return `<div class="q-emoji">${esc(q.emoji)}</div>`;
    return "";
  }

  function optionCards(q, counts, total) {
    return `<div class="opts n${q.opties.length} ${q.tf ? "tf" : ""}">${q.opties
      .map((o, i) => {
        let extra = "";
        let cls = "";
        if (counts) {
          const c = counts[i] || 0;
          const pct = total ? Math.round((c / total) * 100) : 0;
          cls = q.juistSet.includes(i) ? "correct" : "wrong";
          extra = `<span class="opt-count">${c}</span><i class="opt-fill" style="--w:${pct}%"></i>`;
        }
        return `<div class="opt c${i} ${cls}" style="animation-delay:${i * 0.07}s"><span class="shape">${QK.SHAPES[i]}</span><span class="opt-t">${esc(o)}</span>${extra}${
          cls === "correct" ? '<span class="check">✓</span>' : ""
        }</div>`;
      })
      .join("")}</div>`;
  }

  function kindPanel(q) {
    switch (q.kind) {
      case "mc":
        return optionCards(q);
      case "open":
        return `<div class="phone-hint"><span class="ph-icon">⌨</span>Typ je antwoord op je telefoon</div>`;
      case "number":
        return `<div class="phone-hint"><span class="ph-icon">#</span>Vul je schatting in op je telefoon${q.eenheid ? ` <em>(in ${esc(q.eenheid)})</em>` : ""}</div>`;
      case "slider":
        return `<div class="scale"><div class="scale-bar"><i></i></div><div class="scale-labels"><span>${QK.fmtNum(q.min)}${q.eenheid ? " " + esc(q.eenheid) : ""}</span><span>${QK.fmtNum(q.max)}${q.eenheid ? " " + esc(q.eenheid) : ""}</span></div><div class="phone-hint small">Schuif op je telefoon</div></div>`;
      case "order":
        return `<div class="order-list">${G.order
          .map((id, k) => `<div class="order-item" style="animation-delay:${k * 0.07}s"><span class="oi-l">${String.fromCharCode(65 + k)}</span>${esc(q.items[id])}</div>`)
          .join("")}</div><div class="order-ends"><span>↑ ${esc(q.labelBoven || "Eerst")}</span><span>${esc(q.labelOnder || "Laatst")} ↓</span></div>`;
      case "vote":
        return `<div class="vote-grid">${G.voteOptions
          .map((o, k) => `<div class="vote-chip" style="--c:${o.color};animation-delay:${k * 0.03}s">${o.emoji} ${esc(o.name)}</div>`)
          .join("")}</div><div class="phone-hint small">Stem op je telefoon — anoniem tot de onthulling</div>`;
    }
    return "";
  }

  function renderQuestion() {
    topInfo();
    const q = QS[G.qi];
    const hasImg = !!q.afbeelding;
    stage(
      `
      <div class="question ${hasImg ? "with-img" : ""} kind-${q.kind}">
        <div class="q-head">
          <div class="q-label">${esc(q.label)} ${badge(q)}</div>
          <h2 class="q-text">${esc(q.vraag)}</h2>
        </div>
        <div class="q-body">
          ${mediaHtml(q)}
          <div class="q-panel">${kindPanel(q)}</div>
        </div>
        <div class="timer" id="timerRing" style="--p:1"><svg viewBox="0 0 100 100"><circle class="tr-bg" cx="50" cy="50" r="45"/><circle class="tr-fg" cx="50" cy="50" r="45"/></svg><span id="timerNum">${q.tijd}</span></div>
      </div>`,
      "stage-question"
    );
    renderAnsweredBar();
    if (q.type === "onthulling" && (q.effect === "puzzel" || q.effect === "blokjes")) startTileEffect(q);
  }

  /* ---------- Puzzel- en blokjes-effect ---------- */
  let fxTimers = [];
  function clearFx() {
    fxTimers.forEach(clearTimeout);
    fxTimers = [];
  }
  function startTileEffect(q) {
    clearFx();
    const img = new Image();
    img.onload = () => {
      const frame = $("#fxFrame");
      if (!frame) return;
      const box = frame.parentElement.getBoundingClientRect();
      const r = img.naturalWidth / img.naturalHeight;
      const w = Math.min(box.width, box.height * r);
      const h = w / r;
      frame.style.width = w + "px";
      frame.style.height = h + "px";
      const portrait = r < 1;
      const total = Math.min(q.tijd * 0.9, Number(q.effectTijd) || q.tijd * 0.9) * 1000;
      const url = `url("${q.afbeelding.replace(/"/g, '\\"')}")`;
      if (q.effect === "puzzel") {
        const cols = portrait ? 3 : 4,
          rows = portrait ? 4 : 3,
          n = cols * rows;
        // slot[k] = tegel die op plek k ligt
        let slot = QK.shuffle([...Array(n).keys()]);
        while (slot.some((t, k) => t === k) && Math.random() < 0.97) slot = QK.shuffle([...Array(n).keys()]);
        const tiles = [];
        for (let t = 0; t < n; t++) {
          const el = document.createElement("div");
          el.className = "pz";
          el.style.width = 100 / cols + "%";
          el.style.height = 100 / rows + "%";
          el.style.backgroundImage = url;
          el.style.backgroundSize = `${cols * 100}% ${rows * 100}%`;
          el.style.backgroundPosition = `${((t % cols) / (cols - 1)) * 100}% ${(Math.floor(t / cols) / (rows - 1)) * 100}%`;
          frame.appendChild(el);
          tiles.push(el);
        }
        const place = (t, k) => {
          tiles[t].style.left = ((k % cols) * 100) / cols + "%";
          tiles[t].style.top = (Math.floor(k / cols) * 100) / rows + "%";
        };
        slot.forEach((t, k) => place(t, k));
        // Wissels plannen: per plek de juiste tegel terugschuiven
        const swaps = [];
        const s2 = slot.slice();
        QK.shuffle([...Array(n).keys()]).forEach((k) => {
          if (s2[k] === k) return;
          const j = s2.indexOf(k);
          swaps.push([s2[k], k, j]); // tegel k gaat naar plek k, tegel s2[k] naar plek j
          [s2[k], s2[j]] = [s2[j], s2[k]];
        });
        const step = (total - 800) / Math.max(1, swaps.length);
        swaps.forEach(([other, home, from], i) => {
          fxTimers.push(
            setTimeout(() => {
              place(home, home);
              place(other, from);
              tiles[home].classList.add("moving");
              tiles[other].classList.add("moving");
              setTimeout(() => {
                tiles[home].classList.remove("moving");
                tiles[other].classList.remove("moving");
              }, 700);
              QK.sound.tone(520 + i * 40, { dur: 0.08, type: "triangle", vol: 0.05 });
            }, 600 + step * (i + 1))
          );
        });
        fxTimers.push(setTimeout(() => frame.classList.add("solved"), total + 300));
      } else {
        const cols = portrait ? 6 : 8,
          rows = portrait ? 8 : 6,
          n = cols * rows;
        frame.style.backgroundImage = url;
        frame.style.backgroundSize = "100% 100%";
        const cells = [];
        for (let k = 0; k < n; k++) {
          const el = document.createElement("div");
          el.className = "bk";
          el.style.width = 100 / cols + "%";
          el.style.height = 100 / rows + "%";
          el.style.left = ((k % cols) * 100) / cols + "%";
          el.style.top = (Math.floor(k / cols) * 100) / rows + "%";
          frame.appendChild(el);
          cells.push(el);
        }
        const order = QK.shuffle(cells);
        const step = total / n;
        order.forEach((el, i) => fxTimers.push(setTimeout(() => el.classList.add("gone"), step * (i + 1))));
      }
    };
    img.src = q.afbeelding;
  }

  function renderAnsweredBar() {
    if (G.phase !== "question") return;
    const all = Object.values(G.players).sort((a, b) => a.joinOrder - b.joinOrder);
    const total = eligiblePids().length;
    const n = Object.keys(G.answers).length;
    $("#bottom").innerHTML = `
      <div class="answered">
        <div class="answered-count"><b>${n}</b> van ${total} ${total === 1 ? "heeft" : "hebben"} geantwoord</div>
        <div class="answered-chips">${all
          .map((p) => `<span class="ac ${G.answers[p.pid] ? "on" : ""} ${p.online ? "" : "off"}" style="--c:${p.color}" title="${esc(p.name)}">${p.emoji}</span>`)
          .join("")}</div>
      </div>`;
  }

  function refreshLive() {
    if (G.phase === "question") renderAnsweredBar();
    if (G.phase === "lobby") renderLobbyPlayers();
  }

  /* ---------- Controle open vraag ---------- */
  function renderReview() {
    topInfo();
    const q = QS[G.qi];
    const groups = G.reviewGroups;
    const nCorrect = groups.filter((g) => g.correct).reduce((s, g) => s + g.pids.length, 0);
    stage(
      `
      <div class="review">
        <div class="review-head">
          <div class="eyebrow">Controle door de quizmaster</div>
          <h2 class="q-text sm">${esc(q.vraag)}</h2>
          <p class="review-acc">Geaccepteerd: ${(q.geaccepteerd || []).map((a) => `<span class="acc">${esc(a)}</span>`).join(" ")}</p>
        </div>
        <div class="review-grid">${
          groups.length
            ? groups
                .map(
                  (g, i) => `
          <button class="rv ${g.correct ? "ok" : "no"}" data-i="${i}">
            <span class="rv-mark">${g.correct ? "✓" : "✕"}</span>
            <span class="rv-text">${esc(g.text)}</span>
            <span class="rv-who">${g.pids.map((pid) => esc(G.players[pid]?.name || "?")).join(", ")}</span>
            ${g.pids.length > 1 ? `<span class="rv-n">${g.pids.length}×</span>` : ""}
          </button>`
                )
                .join("")
            : `<div class="lp-empty">Niemand heeft een antwoord gegeven.</div>`
        }</div>
      </div>`,
      "stage-review"
    );
    $("#bottom").innerHTML = `<div class="review-foot"><span>Klik op een antwoord om goed/fout om te zetten</span><span><b>${nCorrect}</b> goed · druk <kbd>spatie</kbd> voor de uitslag</span></div>`;
    $$(".rv").forEach((b) => (b.onclick = () => toggleGroup(Number(b.dataset.i))));
  }

  /* ---------- Uitslag per vraag ---------- */
  function chip(p, extra = "") {
    return `<span class="pchip" style="--c:${p.color}">${p.emoji} ${esc(p.name)}${extra}</span>`;
  }

  function renderReveal() {
    topInfo();
    const q = QS[G.qi];
    const R = G.results;
    const nAns = Object.keys(G.answers).length;
    let main = "";
    let winnersHtml = "";

    const correctPlayers = Object.entries(R.per)
      .filter(([, r]) => r.correct)
      .map(([pid, r]) => ({ p: G.players[pid], r }))
      .filter((x) => x.p)
      .sort((a, b) => b.r.points - a.r.points);

    if (q.kind === "mc") {
      main = `
        <div class="answer-banner"><span class="ab-label">${q.juistSet.length > 1 ? "De juiste antwoorden" : "Het juiste antwoord"}</span><span class="ab-text ${correctText(q).length > 28 ? "long" : ""}">${
          q.juistSet.length === q.opties.length && q.opties.length > 1
            ? "Allemaal goed 😏"
            : q.juistSet.length > 1
            ? q.juistSet.map((k) => esc(q.opties[k])).join(" &amp; ")
            : `<span class="shape s${q.juistIdx}">${QK.SHAPES[q.juistIdx]}</span>${esc(q.opties[q.juistIdx])}`
        }</span></div>
        ${optionCards(q, R.counts, nAns)}`;
    } else if (q.kind === "open") {
      const groups = G.reviewGroups || [];
      const max = Math.max(1, ...groups.map((g) => g.pids.length));
      main = `
        <div class="answer-banner"><span class="ab-label">Het juiste antwoord</span><span class="ab-text">${esc(correctText(q))}</span></div>
        <div class="open-bars">${groups
          .slice(0, 8)
          .map(
            (g, i) =>
              `<div class="ob ${g.correct ? "ok" : "no"}" style="animation-delay:${i * 0.06}s"><span class="ob-t">${esc(g.text)}</span><span class="ob-bar"><i style="--w:${(g.pids.length / max) * 100}%"></i></span><span class="ob-n">${g.pids.length}</span></div>`
          )
          .join("")}${groups.length > 8 ? `<div class="ob-more">+ ${groups.length - 8} andere antwoorden</div>` : ""}</div>`;
    } else if (q.kind === "number" || q.kind === "slider") {
      const ranked = R.ranked || [];
      let lo, hi;
      if (q.kind === "slider") {
        lo = q.min;
        hi = q.max;
      } else {
        const vals = ranked.map((r) => r.value).concat(q.juist);
        lo = Math.min(...vals);
        hi = Math.max(...vals);
        const pad = (hi - lo) * 0.08 || Math.abs(q.juist) * 0.2 || 1;
        lo -= pad;
        hi += pad;
      }
      const pos = (v) => ((Math.min(hi, Math.max(lo, v)) - lo) / (hi - lo || 1)) * 100;
      const medals = ["🥇", "🥈", "🥉"];
      main = `
        <div class="answer-banner"><span class="ab-label">Het juiste antwoord</span><span class="ab-text num">${QK.fmtNum(q.juist)}${q.eenheid ? ` <small>${esc(q.eenheid)}</small>` : ""}</span></div>
        <div class="numline">
          <div class="nl-axis"></div>
          ${ranked
            .map((r, i) => {
              const p = G.players[r.pid];
              return p ? `<span class="nl-dot ${i < 3 ? "top" : ""}" style="left:${pos(r.value)}%;--c:${p.color};animation-delay:${0.3 + i * 0.04}s" title="${esc(p.name)}">${p.emoji}</span>` : "";
            })
            .join("")}
          <span class="nl-correct" style="left:${pos(q.juist)}%"><i></i><b>${QK.fmtNum(q.juist)}</b></span>
          <div class="nl-ends"><span>${QK.fmtNum(Math.round(lo * 100) / 100)}</span><span>${QK.fmtNum(Math.round(hi * 100) / 100)}</span></div>
        </div>
        <div class="top3">${ranked
          .slice(0, 3)
          .map((r, i) => {
            const p = G.players[r.pid];
            if (!p) return "";
            return `<div class="t3" style="animation-delay:${0.6 + i * 0.15}s"><span class="t3-m">${medals[i]}</span>${chip(p)}<span class="t3-v">${QK.fmtNum(r.value)}${
              q.eenheid ? " " + esc(q.eenheid) : ""
            }</span><span class="t3-d">${r.err === 0 ? "precies goed!" : "± " + QK.fmtNum(Math.round(r.err * 100) / 100)}</span><span class="t3-p">+${R.per[r.pid].points}</span></div>`;
          })
          .join("")}</div>`;
    } else if (q.kind === "order") {
      main = `
        <div class="answer-banner"><span class="ab-label">De juiste volgorde</span></div>
        <div class="order-list solved">${q.items
          .map((t, k) => `<div class="order-item" style="animation-delay:${k * 0.12}s"><span class="oi-l">${k + 1}</span>${esc(t)}</div>`)
          .join("")}</div>
        <p class="reveal-note">${R.perfect} van ${Object.keys(G.players).length} had de volgorde helemaal goed</p>`;
    } else if (q.kind === "vote") {
      const tally = R.tally || {};
      const rows = (G.voteOptions || [])
        .map((o) => ({ o, n: tally[o.pid] || 0, voters: Object.entries(G.answers).filter(([, a]) => a.value === o.pid).map(([pid]) => G.players[pid]) }))
        .filter((r) => r.n > 0)
        .sort((a, b) => b.n - a.n);
      const max = Math.max(1, ...rows.map((r) => r.n));
      const winnerNames = R.winners.map((w) => G.players[w]?.name || (G.voteOptions || []).find((o) => o.pid === w)?.name).filter(Boolean);
      main = `
        <div class="answer-banner vote"><span class="ab-label">Volgens jullie…</span><span class="ab-text">${winnerNames.length ? "👑 " + winnerNames.map(esc).join(" & ") : "Niemand gestemd"}</span></div>
        <div class="vote-bars">${rows
          .slice(0, 8)
          .map(
            (r, i) => `<div class="vb ${R.winners.includes(r.o.pid) ? "win" : ""}" style="--c:${r.o.color};animation-delay:${i * 0.12}s">
              <span class="vb-name">${r.o.emoji} ${esc(r.o.name)}</span>
              <span class="vb-bar"><i style="--w:${(r.n / max) * 100}%"></i></span>
              <span class="vb-n">${r.n}</span>
              <span class="vb-voters">${r.voters.filter(Boolean).map((v) => esc(v.name)).join(", ")}</span>
            </div>`
          )
          .join("")}</div>`;
      const maj = Object.entries(R.per)
        .filter(([, r]) => r.majority)
        .map(([pid]) => G.players[pid])
        .filter(Boolean);
      winnersHtml = maj.length
        ? `<div class="winners"><span class="w-label">Met de meerderheid mee · +${250 * (q.dubbel ? 2 : 1)}</span><div class="w-chips">${maj.map((p) => chip(p)).join("")}</div></div>`
        : "";
    }

    if (q.kind !== "vote") {
      const shown = q.kind === "number" || q.kind === "slider" ? [] : correctPlayers;
      if (q.kind === "number" || q.kind === "slider") {
        winnersHtml = "";
      } else {
        winnersHtml = shown.length
          ? `<div class="winners"><span class="w-label">Goed (${shown.length})</span><div class="w-chips">${shown
              .map(({ p, r }) => chip(p, ` <b>+${r.points}</b>${r.streak >= 3 ? ` <span class="fire">🔥${r.streak}</span>` : ""}`))
              .join("")}</div></div>`
          : `<div class="winners none"><span class="w-label">Niemand had het goed 😬</span></div>`;
      }
    }

    stage(
      `
      <div class="reveal ${q.afbeelding ? "with-img" : ""} kind-${q.kind}">
        <div class="reveal-head"><div class="q-label">${esc(q.label)} ${badge(q)}</div><h2 class="q-text sm">${esc(q.vraag)}</h2></div>
        <div class="reveal-body">
          ${q.afbeelding ? mediaHtml(q, true) : ""}
          <div class="reveal-main">${main}${q.uitleg ? `<p class="uitleg">${esc(q.uitleg)}</p>` : ""}</div>
        </div>
      </div>`,
      "stage-reveal"
    );
    const done = G.qi + 1;
    const nextLabel = done >= QS.length ? "naar de finale" : scoreboardAfter(G.qi) ? "tussenstand" : "volgende vraag";
    $("#bottom").innerHTML = `${winnersHtml}<div class="next-hint"><kbd>spatie</kbd> ${nextLabel}</div>`;
  }

  /* ---------- Tussenstand ---------- */
  function renderScoreboard(isResume) {
    topInfo();
    const sp = sortedPlayers();
    const top = sp.slice(0, 5);
    const r = ranks();
    const max = Math.max(1, ...top.map((p) => p.score));
    stage(
      `
      <div class="scoreboard">
        <div class="eyebrow">${isResume ? "Welkom terug" : `Na ${G.qi + 1} van ${QS.length} vragen`}</div>
        <h1 class="display sm">Tussenstand</h1>
        <div class="sb-list">${top
          .map((p, i) => {
            const prev = G.prevRanks[p.pid];
            const diff = prev ? prev - r[p.pid] : 0;
            const mv = diff > 0 ? `<span class="mv up">▲ ${diff}</span>` : diff < 0 ? `<span class="mv down">▼ ${-diff}</span>` : `<span class="mv"></span>`;
            return `<div class="sb-row r${i + 1}" style="--c:${p.color};--w:${(p.score / max) * 100}%;animation-delay:${(top.length - i) * 0.35}s">
              <span class="sb-rank">${r[p.pid]}</span>
              <span class="sb-em">${p.emoji}</span>
              <span class="sb-name">${esc(p.name)} ${p.streak >= 3 ? `<span class="fire">🔥${p.streak}</span>` : ""}</span>
              ${mv}
              <span class="sb-bar"><i></i></span>
              <span class="sb-score" data-from="${p.score - (isResume ? 0 : p.lastPoints || 0)}" data-to="${p.score}">${p.score}</span>
            </div>`;
          })
          .join("")}</div>
      </div>`,
      "stage-scoreboard"
    );
    $$(".sb-score").forEach((el, i) => {
      const delay = (top.length - i) * 350 + 300;
      el.textContent = Number(el.dataset.from).toLocaleString("nl-NL");
      setTimeout(() => QK.countUp(el, Number(el.dataset.from), Number(el.dataset.to), 1000), delay);
    });
    $("#bottom").innerHTML = `<div class="next-hint"><kbd>spatie</kbd> ${G.qi + 1 >= QS.length ? "naar de finale" : "volgende vraag"}</div>`;
  }

  /* ---------- Podium ---------- */
  function renderPodium() {
    topInfo();
    $("#topRight").innerHTML = `<span class="pill">Finale</span>`;
    const sp = sortedPlayers();
    const r = ranks();
    const slots = [sp[1], sp[0], sp[2]]; // links 2e, midden 1e, rechts 3e
    const cls = ["second", "first", "third"];
    stage(
      `
      <div class="podium-wrap">
        <div class="eyebrow">De winnaars van</div>
        <h1 class="display sm">${esc(QUIZ.titel)}</h1>
        <div class="podium">${slots
          .map((p, i) =>
            p
              ? `<div class="pod ${cls[i]}" style="--c:${p.color}">
                <div class="pod-person"><div class="pod-em">${p.emoji}</div><div class="pod-name">${esc(p.name)}</div><div class="pod-score">${p.score.toLocaleString("nl-NL")}</div></div>
                <div class="pod-block"><span>${r[p.pid]}</span></div>
              </div>`
              : `<div class="pod ${cls[i]} empty"><div class="pod-block"><span></span></div></div>`
          )
          .join("")}</div>
      </div>`,
      "stage-podium"
    );
    $("#bottom").innerHTML = `<div class="next-hint" id="podHint">…</div>`;
    QK.sound.drumroll(2.2);
    const show = (sel, t, fn) =>
      setTimeout(() => {
        $(sel)?.classList.add("in");
        fn && fn();
      }, t);
    $$(".pod .pod-block").forEach((b) => b.parentElement.classList.add("blocks"));
    show(".pod.third", 2300, () => QK.sound.bell(659.25, 0, 0.2));
    show(".pod.second", 4000, () => {
      QK.sound.bell(783.99, 0, 0.2);
      QK.sound.drumroll(2.6);
    });
    show(".pod.first", 6800, () => {
      QK.sound.fanfare();
      QK.confetti({ duration: 5000 });
      G.podiumDone = true;
      const h = $("#podHint");
      if (h) h.innerHTML = `<kbd>spatie</kbd> volledige ranglijst`;
    });
  }

  /* ---------- Eindstand ---------- */
  function renderFinal() {
    topInfo();
    $("#topRight").innerHTML = `<span class="pill">Eindstand</span>`;
    const sp = sortedPlayers();
    const r = ranks();
    stage(
      `
      <div class="final">
        <h1 class="display sm">Eindstand</h1>
        <div class="final-grid ${sp.length > 10 ? "two" : ""}" style="--rows:${Math.ceil(sp.length / 2)}">${sp
          .map(
            (p, i) => `<div class="fr ${r[p.pid] <= 3 ? "top r" + r[p.pid] : ""}" style="--c:${p.color};animation-delay:${i * 0.05}s">
            <span class="fr-rank">${r[p.pid]}</span><span class="fr-em">${p.emoji}</span><span class="fr-name">${esc(p.name)}</span>
            <span class="fr-stats">${p.correctCount} goed · beste reeks ${p.bestStreak}</span>
            <span class="fr-score">${p.score.toLocaleString("nl-NL")}</span></div>`
          )
          .join("")}</div>
      </div>`,
      "stage-final"
    );
    $("#bottom").innerHTML = `<div class="next-hint">Bedankt voor het spelen — fijne feestdagen ✦</div>`;
    setTimeout(() => QK.confetti({ duration: 2000 }), 400);
  }

  QK.Host = { boot, _G: G, _refresh: refreshLive };
})();
