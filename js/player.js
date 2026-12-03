/* ==========================================================================
   SPELER / TELEFOON
   ========================================================================== */
(function () {
  const { $, $$, esc } = QK;
  const KEY = "kerstquiz-player-v1";

  const P = {
    code: "",
    name: "",
    pid: null,
    peer: null,
    conn: null,
    joined: false, // ooit welkom ontvangen voor deze code
    view: null,
    me: null,
    kicked: false,
    connecting: false,
    retryT: null,
    connectT: null,
    localDeadline: 0,
    timerRaf: null,
    renderedKey: null,
    orderPick: [],
    lastResultKey: null,
  };

  function boot(code) {
    $("#app").innerHTML = `<div class="phone" id="phone"></div>`;
    const saved = QK.store.get(KEY);
    P.code = code || "";
    if (saved && saved.pid && saved.code && (!code || saved.code === code) && Date.now() - (saved.at || 0) < 1000 * 60 * 60 * 18) {
      P.code = saved.code;
      P.name = saved.name;
      P.pid = saved.pid;
      P.joined = true;
      renderConnecting(`Opnieuw verbinden als ${P.name}…`, true);
      connect();
    } else {
      renderJoin();
    }
    document.addEventListener("visibilitychange", () => {
      if (document.visibilityState === "visible" && P.joined && !P.kicked && !(P.conn && P.conn.open)) {
        connect();
      }
      if (document.visibilityState === "visible") QK.wakeLock();
    });
    window.addEventListener("online", () => P.joined && !(P.conn && P.conn.open) && connect());
  }

  function phone(html, cls = "") {
    const el = $("#phone");
    el.className = "phone " + cls;
    el.innerHTML = html;
  }

  /* ---------- Startscherm / meedoen ---------- */
  function renderJoin(err) {
    const saved = QK.store.get(KEY);
    phone(
      `
      <div class="join fade-up">
        <div class="join-top">
          <div class="eyebrow">${esc((window.QUIZ && QUIZ.ondertitel) || "Kerst")}</div>
          <h1 class="display">${esc((window.QUIZ && QUIZ.titel) || "De Grote Kerstquiz")}</h1>
        </div>
        <form class="join-form" id="joinForm" autocomplete="off">
          <label class="fld"><span>Gamecode</span>
            <input id="inCode" class="in-code" maxlength="4" inputmode="text" autocapitalize="characters" spellcheck="false" placeholder="ABCD" value="${esc(P.code)}">
          </label>
          <label class="fld"><span>Jouw naam</span>
            <input id="inName" maxlength="16" placeholder="Bijv. Tante Ria" value="${esc(P.name || (saved && saved.name) || "")}" autocomplete="nickname">
          </label>
          ${err ? `<div class="form-err">${esc(err)}</div>` : ""}
          <button class="btn gold big block" type="submit">Meedoen</button>
        </form>
        <a class="host-link" href="?host">Quiz hosten</a>
        <div class="credit-m">a Sakusei Studio production</div>
      </div>`,
      "ph-join"
    );
    const inCode = $("#inCode");
    inCode.addEventListener("input", () => (inCode.value = inCode.value.toUpperCase().replace(/[^A-Z]/g, "")));
    $(P.code ? "#inName" : "#inCode").focus();
    $("#joinForm").onsubmit = (e) => {
      e.preventDefault();
      const code = inCode.value.trim().toUpperCase();
      const name = $("#inName").value.replace(/\s+/g, " ").trim();
      if (code.length !== 4) return renderJoin("De code bestaat uit 4 letters.");
      if (!name) return renderJoin("Vul je naam in.");
      if (P.code !== code || !P.pid || P.name !== name) {
        P.pid = QK.uid();
      }
      P.code = code;
      P.name = name;
      P.joined = false;
      P.kicked = false;
      QK.wakeLock();
      renderConnecting("Verbinden met de quiz…");
      connect();
    };
  }

  function renderConnecting(msg, allowCancel) {
    phone(
      `
      <div class="center-msg fade-up">
        <div class="spinner"></div>
        <p>${esc(msg)}</p>
        ${allowCancel ? `<button class="link" id="btnOther">Andere naam of code</button>` : ""}
      </div>`,
      "ph-wait"
    );
    if (allowCancel)
      $("#btnOther").onclick = () => {
        leave(false);
      };
  }

  /* ---------- Verbinding ---------- */
  function connect() {
    clearTimeout(P.retryT);
    clearTimeout(P.connectT);
    if (P.connecting) return;
    P.connecting = true;
    if (!P.peer || P.peer.destroyed) {
      P.peer = new Peer(QK.peerOptions());
      P.peer.on("open", () => openConn());
      P.peer.on("error", onPeerError);
      P.peer.on("disconnected", () => {
        if (!P.peer.destroyed) setTimeout(() => !P.peer.destroyed && P.peer.disconnected && P.peer.reconnect(), 1000);
      });
    } else if (P.peer.disconnected) {
      try {
        P.peer.reconnect();
      } catch (e) {}
      P.peer.once("open", () => openConn());
    } else if (P.peer.open) {
      openConn();
    }
    P.connectT = setTimeout(() => {
      if (!(P.conn && P.conn.open)) {
        P.connecting = false;
        if (P.joined) scheduleRetry();
        else renderJoin("Geen verbinding. Klopt de code en draait de quiz op de tv?");
      }
    }, 15000);
  }

  function openConn() {
    if (P.conn) {
      try {
        P.conn._dead = true;
        P.conn.close();
      } catch (e) {}
    }
    const conn = P.peer.connect(QK.ID_PREFIX + P.code, { reliable: true });
    P.conn = conn;
    conn.on("open", () => {
      P.connecting = false;
      clearTimeout(P.connectT);
      conn.send({ t: "hello", pid: P.pid, name: P.name });
      document.body.classList.remove("offline");
    });
    conn.on("data", onData);
    conn.on("close", () => {
      if (conn._dead || conn !== P.conn) return;
      P.connecting = false;
      if (!P.kicked && P.joined) {
        document.body.classList.add("offline");
        scheduleRetry();
      }
    });
    conn.on("error", () => {});
  }

  function onPeerError(err) {
    console.warn("peer error", err.type);
    P.connecting = false;
    if (err.type === "peer-unavailable") {
      clearTimeout(P.connectT);
      if (!P.joined) {
        renderJoin(`Geen quiz gevonden met code ${P.code}. Klopt de code?`);
      } else {
        document.body.classList.add("offline");
        scheduleRetry(3000);
      }
    } else if (err.type === "browser-incompatible") {
      renderJoin("Deze browser ondersteunt geen WebRTC. Probeer Safari of Chrome.");
    } else if (["network", "server-error", "socket-error", "socket-closed", "disconnected"].includes(err.type)) {
      if (P.joined) scheduleRetry(2500);
      else {
        clearTimeout(P.connectT);
        renderJoin("Geen internetverbinding met de server. Probeer het opnieuw.");
      }
    }
  }

  function scheduleRetry(ms = 2000) {
    clearTimeout(P.retryT);
    showOfflineBanner();
    P.retryT = setTimeout(() => {
      if (P.peer && (P.peer.destroyed || P.peer.disconnected)) {
        try {
          P.peer.destroy();
        } catch (e) {}
        P.peer = null;
      }
      connect();
    }, ms);
  }

  function showOfflineBanner() {
    if ($("#offlineBanner")) return;
    const b = document.createElement("div");
    b.id = "offlineBanner";
    b.className = "offline-banner";
    b.innerHTML = `<span class="dot"></span> Verbinding kwijt — opnieuw verbinden…`;
    document.body.appendChild(b);
  }

  function leave(sendLeave = true) {
    if (sendLeave && P.conn && P.conn.open) P.conn.send({ t: "leave" });
    QK.store.del(KEY);
    P.joined = false;
    P.kicked = true;
    clearTimeout(P.retryT);
    clearTimeout(P.connectT);
    try {
      P.conn && (P.conn._dead = true) && P.conn.close();
    } catch (e) {}
    P.pid = null;
    renderJoin();
    P.kicked = false;
  }

  function onData(msg) {
    if (!msg || typeof msg !== "object") return;
    if (msg.t === "reject") {
      P.joined = false;
      QK.store.del(KEY);
      renderJoin(msg.reason);
      return;
    }
    if (msg.t === "kicked") {
      P.kicked = true;
      QK.store.del(KEY);
      phone(`<div class="center-msg"><div class="big-emoji">👋</div><p>Je bent uit het spel gehaald door de quizmaster.</p><button class="btn ghost" onclick="location.href='?'">Opnieuw meedoen</button></div>`);
      return;
    }
    if (msg.t === "welcome") {
      P.joined = true;
      P.name = msg.name;
      P.me = msg;
      document.body.classList.remove("offline");
      $("#offlineBanner")?.remove();
      QK.store.set(KEY, { code: P.code, pid: P.pid, name: P.name, at: Date.now() });
      return;
    }
    if (msg.t === "view") {
      $("#offlineBanner")?.remove();
      P.view = msg;
      QK.store.set(KEY, { code: P.code, pid: P.pid, name: P.name, at: Date.now() });
      render();
    }
  }

  function sendAnswer(value) {
    if (!P.conn || !P.conn.open) return QK.toast("Geen verbinding — even geduld");
    P.conn.send({ t: "answer", qi: P.view.qi, value });
    if (navigator.vibrate) navigator.vibrate(25);
    // optimistisch: toon wachtscherm
    P.view = Object.assign({}, P.view, { answered: true, myAnswer: "…" });
    renderWaiting(true);
  }

  /* ---------- Weergave ---------- */
  function header(v) {
    const me = v.me;
    return `<div class="ph-head">
      <div class="ph-me"><span class="ph-av" style="--c:${me.color}">${me.emoji}</span><span class="ph-name">${esc(me.name)}</span></div>
      <div class="ph-score"><b>${me.score.toLocaleString("nl-NL")}</b><small>punten</small></div>
    </div>`;
  }

  function render() {
    const v = P.view;
    if (!v) return;
    const key = `${v.phase}:${v.qi}:${v.answered ? 1 : 0}`;
    const same = key === P.renderedKey;
    P.renderedKey = key;
    cancelAnimationFrame(P.timerRaf);
    switch (v.phase) {
      case "lobby":
      case "setup":
        return renderLobby(v);
      case "intro":
        return renderIntro(v);
      case "question":
        if (v.answered) return renderWaiting();
        if (same && $(".answer-ui")) {
          P.localDeadline = Date.now() + (v.remaining || 0);
          return runTimer(v);
        }
        return renderQuestion(v);
      case "review":
        return renderReview(v);
      case "reveal":
        return renderResult(v);
      case "scoreboard":
        return renderStanding(v);
      case "podium":
      case "final":
        return renderFinal(v);
    }
  }

  function renderLobby(v) {
    phone(
      `
      ${header(v)}
      <div class="center-msg fade-up">
        <div class="avatar-big" style="--c:${v.me.color}">${v.me.emoji}</div>
        <h2 class="display sm">Je doet mee, ${esc(v.me.name)}!</h2>
        <p class="muted">Kijk naar het grote scherm.<br>De quiz begint zo.</p>
        <div class="lobby-count">${v.me.n} ${v.me.n === 1 ? "speler" : "spelers"} binnen</div>
        <button class="link" id="btnLeave">Naam wijzigen</button>
      </div>`,
      "ph-lobby"
    );
    $("#btnLeave").onclick = () => leave(true);
  }

  function renderIntro(v) {
    phone(
      `
      ${header(v)}
      <div class="center-msg intro-m fade-up">
        ${v.q.ronde ? `<div class="intro-round m"><span>Ronde ${v.q.ronde.n}</span>${esc(v.q.ronde.naam)}</div>` : ""}
        <div class="eyebrow">Vraag ${v.qi + 1} van ${v.total}</div>
        <div class="intro-type">${esc(v.q.label)}</div>
        ${v.q.dubbel ? `<div class="badge-double">✦ Dubbele punten ✦</div>` : ""}
        <h2 class="q-m">${esc(v.q.vraag)}</h2>
        <div class="ready">Maak je klaar…</div>
      </div>`,
      "ph-intro"
    );
  }

  function timerBar() {
    return `<div class="ph-timer"><i id="phTimer"></i></div>`;
  }

  function runTimer(v) {
    const total = v.q.tijd * 1000;
    const el = $("#phTimer");
    const f = () => {
      const rem = Math.max(0, P.localDeadline - Date.now());
      if (el) {
        el.style.transform = `scaleX(${rem / total})`;
        el.classList.toggle("urgent", rem < 5000);
      }
      if (rem > 0) P.timerRaf = requestAnimationFrame(f);
    };
    f();
  }

  function renderQuestion(v) {
    const q = v.q;
    P.localDeadline = Date.now() + (v.remaining || 0);
    let ui = "";
    switch (q.kind) {
      case "mc":
        ui = `<div class="mc ${q.tf ? "tf" : ""} n${q.opties.length}">${q.opties
          .map((o, i) => `<button class="mc-btn c${q.tf ? (i === 0 ? 3 : 0) : i}" data-i="${i}"><span class="shape">${q.tf ? (i === 0 ? "✓" : "✕") : QK.SHAPES[i]}</span><span class="mc-t">${esc(o)}</span></button>`)
          .join("")}</div>`;
        break;
      case "open":
        ui = `<form class="free" id="freeForm" autocomplete="off">
            <input id="inFree" maxlength="60" placeholder="Typ je antwoord" autocomplete="off" autocorrect="off" spellcheck="false">
            <button class="btn gold big block" type="submit">Verstuur</button>
          </form>`;
        break;
      case "number":
        ui = `<form class="free" id="numForm" autocomplete="off">
            <div class="num-wrap"><input id="inNum" inputmode="decimal" placeholder="0" autocomplete="off">${q.eenheid ? `<span class="unit">${esc(q.eenheid)}</span>` : ""}</div>
            <div class="num-preview" id="numPrev">&nbsp;</div>
            <button class="btn gold big block" type="submit">Verstuur schatting</button>
          </form>`;
        break;
      case "slider": {
        const mid = Math.round(((q.min + q.max) / 2) / q.stap) * q.stap;
        ui = `<div class="slider-ui">
            <div class="sl-val"><span id="slVal">${QK.fmtNum(mid)}</span>${q.eenheid ? `<small>${esc(q.eenheid)}</small>` : ""}</div>
            <input type="range" id="inSl" min="${q.min}" max="${q.max}" step="${q.stap}" value="${mid}">
            <div class="sl-ends"><span>${QK.fmtNum(q.min)}</span><span>${QK.fmtNum(q.max)}</span></div>
            <div class="sl-fine"><button class="btn ghost" data-d="-1">−</button><button class="btn ghost" data-d="1">+</button></div>
            <button class="btn gold big block" id="slSend">Verstuur</button>
          </div>`;
        break;
      }
      case "order":
        P.orderPick = [];
        ui = `<div class="order-ui">
            <div class="ord-hint">Tik in volgorde: <b>${esc(q.labelBoven)}</b> → <b>${esc(q.labelOnder)}</b></div>
            <div class="ord-items">${q.items
              .map((it, k) => `<button class="ord-btn" data-id="${it.id}"><span class="ord-l">${String.fromCharCode(65 + k)}</span><span class="ord-t">${esc(it.text)}</span><span class="ord-n"></span></button>`)
              .join("")}</div>
            <div class="ord-actions"><button class="btn ghost" id="ordReset">Opnieuw</button><button class="btn gold" id="ordSend" disabled>Verstuur</button></div>
          </div>`;
        break;
      case "vote":
        ui = `<div class="vote-ui">${q.players
          .map((p) => `<button class="vote-btn" data-pid="${p.pid}" style="--c:${p.color}"><span>${p.emoji}</span>${esc(p.name)}${p.name === v.me.name ? " <small>(jij)</small>" : ""}</button>`)
          .join("")}</div>`;
        break;
    }
    phone(
      `
      ${timerBar()}
      ${header(v)}
      <div class="q-area">
        <div class="q-meta">Vraag ${v.qi + 1}/${v.total} · ${esc(q.label)}${q.dubbel ? ` · <span class="gold-t">2× punten</span>` : ""}</div>
        <div class="q-m sm">${esc(q.vraag)}</div>
      </div>
      <div class="answer-ui kind-${q.kind}">${ui}</div>`,
      "ph-question"
    );
    runTimer(v);
    bindQuestion(q);
  }

  function parseNumber(s) {
    let t = String(s || "")
      .toLowerCase()
      .replace(/\s+/g, "")
      .replace(/€/g, "");
    let mult = 1;
    const m = t.match(/(miljard|mld|miljoen|mln|mio|m|duizend|k)$/);
    if (m) {
      mult = { miljard: 1e9, mld: 1e9, miljoen: 1e6, mln: 1e6, mio: 1e6, m: 1e6, duizend: 1e3, k: 1e3 }[m[1]];
      t = t.slice(0, -m[1].length);
    }
    // 2.200.000 → duizendtallen; 15,4 → decimaal
    if (/^-?\d{1,3}(\.\d{3})+(,\d+)?$/.test(t)) t = t.replace(/\./g, "").replace(",", ".");
    else if (/^-?\d{1,3}(,\d{3})+(\.\d+)?$/.test(t)) t = t.replace(/,/g, "");
    else t = t.replace(",", ".");
    const n = parseFloat(t);
    return isFinite(n) && /^-?[\d.]+$/.test(t) ? n * mult : NaN;
  }

  function bindQuestion(q) {
    if (q.kind === "mc") {
      $$(".mc-btn").forEach((b) =>
        b.addEventListener("click", () => {
          b.classList.add("picked");
          sendAnswer(Number(b.dataset.i));
        })
      );
    }
    if (q.kind === "open") {
      $("#freeForm").onsubmit = (e) => {
        e.preventDefault();
        const v = $("#inFree").value.trim();
        if (!v) return;
        $("#inFree").blur();
        sendAnswer(v);
      };
    }
    if (q.kind === "number") {
      const inp = $("#inNum");
      inp.addEventListener("input", () => {
        const n = parseNumber(inp.value);
        $("#numPrev").innerHTML = inp.value && !isNaN(n) ? `= ${QK.fmtNum(n)}${q.eenheid ? " " + esc(q.eenheid) : ""}` : inp.value ? "Dat is geen getal" : "&nbsp;";
      });
      $("#numForm").onsubmit = (e) => {
        e.preventDefault();
        const n = parseNumber(inp.value);
        if (isNaN(n)) return QK.toast("Vul een getal in");
        inp.blur();
        sendAnswer(n);
      };
    }
    if (q.kind === "slider") {
      const sl = $("#inSl");
      const upd = () => ($("#slVal").textContent = QK.fmtNum(Number(sl.value)));
      sl.addEventListener("input", upd);
      $$(".sl-fine button").forEach(
        (b) =>
          (b.onclick = () => {
            const nv = Math.min(q.max, Math.max(q.min, Number(sl.value) + Number(b.dataset.d) * q.stap));
            sl.value = Math.round(nv * 1e6) / 1e6;
            upd();
          })
      );
      $("#slSend").onclick = () => sendAnswer(Number(sl.value));
    }
    if (q.kind === "order") {
      const upd = () => {
        $$(".ord-btn").forEach((b) => {
          const idx = P.orderPick.indexOf(Number(b.dataset.id));
          b.classList.toggle("on", idx >= 0);
          b.querySelector(".ord-n").textContent = idx >= 0 ? idx + 1 : "";
        });
        $("#ordSend").disabled = P.orderPick.length !== q.items.length;
      };
      $$(".ord-btn").forEach(
        (b) =>
          (b.onclick = () => {
            const id = Number(b.dataset.id);
            const idx = P.orderPick.indexOf(id);
            if (idx >= 0) {
              if (idx === P.orderPick.length - 1) P.orderPick.pop(); // laatste ongedaan maken
            } else P.orderPick.push(id);
            if (navigator.vibrate) navigator.vibrate(10);
            upd();
          })
      );
      $("#ordReset").onclick = () => {
        P.orderPick = [];
        upd();
      };
      $("#ordSend").onclick = () => sendAnswer(P.orderPick.slice());
    }
    if (q.kind === "vote") {
      $$(".vote-btn").forEach((b) => (b.onclick = () => sendAnswer(b.dataset.pid)));
    }
  }

  function renderWaiting(optimistic) {
    const v = P.view;
    phone(
      `
      ${header(v)}
      <div class="center-msg fade-up">
        <div class="sent-check">✓</div>
        <h2 class="display sm">Antwoord binnen</h2>
        ${v.myAnswer && v.myAnswer !== "…" ? `<div class="my-answer">${esc(v.myAnswer)}</div>` : ""}
        <p class="muted">Even wachten op de rest…</p>
      </div>`,
      "ph-waiting"
    );
  }

  function renderReview(v) {
    phone(
      `
      ${header(v)}
      <div class="center-msg fade-up">
        <div class="spinner slow"></div>
        <h2 class="display sm">De quizmaster checkt de antwoorden…</h2>
        ${v.myAnswer ? `<div class="my-answer">${esc(v.myAnswer)}</div>` : `<p class="muted">Jij hebt niets ingevuld.</p>`}
      </div>`,
      "ph-review"
    );
  }

  function rankLine(v, prev) {
    const r = v.me.rank;
    let mv = "";
    if (prev && prev !== r) mv = prev > r ? `<span class="mv up">▲ ${prev - r}</span>` : `<span class="mv down">▼ ${r - prev}</span>`;
    return `<div class="rank-line">Je staat <b>${r}e</b> van ${v.me.n} ${mv}</div>`;
  }

  function renderResult(v) {
    const r = v.result;
    const key = `${v.qi}`;
    const fresh = P.lastResultKey !== key;
    P.lastResultKey = key;
    let cls, title, sub = "";
    if (v.q.kind === "vote") {
      cls = r.majority ? "good" : "neutral";
      title = r.majority ? "Met de meerderheid mee!" : r.answered ? "Eigenwijs gestemd" : "Niet gestemd";
      sub = r.winners && r.winners.length ? `De meeste stemmen: <b>${r.winners.map(esc).join(" & ")}</b>` : "";
      if (r.votesForMe) sub += `<br>Jij kreeg zelf <b>${r.votesForMe}</b> ${r.votesForMe === 1 ? "stem" : "stemmen"} 👀`;
    } else if (!r.answered) {
      cls = "bad";
      title = "Te laat!";
      sub = `Het antwoord was <b>${esc(r.correctText)}</b>`;
    } else if (v.q.kind === "number" || v.q.kind === "slider") {
      cls = r.correct ? "good" : r.points > 0 ? "neutral" : "bad";
      title = r.err === 0 ? "Precies goed!" : r.correct ? "Heel dichtbij!" : r.points > 0 ? "Aardig in de buurt" : "Ver ernaast";
      sub = `Jij: <b>${esc(r.myAnswer)}</b><br>Antwoord: <b>${esc(r.correctText)}</b>`;
    } else if (v.q.kind === "order") {
      cls = r.correct ? "good" : r.points > 0 ? "neutral" : "bad";
      title = r.correct ? "Perfecte volgorde!" : `${r.positions || 0} op de juiste plek`;
      if (!r.correct) sub = `Juist: ${esc(r.correctText)}`;
    } else {
      cls = r.correct ? "good" : "bad";
      title = r.correct ? "Goed!" : "Helaas…";
      sub = r.correct ? "" : `Het antwoord was <b>${esc(r.correctText)}</b>`;
    }
    const streak = r.streak >= 2 && r.correct ? `<div class="streak">🔥 ${r.streak} op rij${r.streakBonus ? ` · +${r.streakBonus} bonus` : ""}</div>` : "";
    phone(
      `
      ${header(v)}
      <div class="result ${cls} ${fresh ? "anim" : ""}">
        <div class="res-icon">${cls === "good" ? "✓" : cls === "bad" ? "✕" : "≈"}</div>
        <h2 class="res-title">${title}</h2>
        <div class="res-points">+<span id="resPts">${r.points}</span></div>
        ${streak}
        ${sub ? `<p class="res-sub">${sub}</p>` : ""}
      </div>
      ${rankLine(v, r.prevRank)}`,
      "ph-result " + cls
    );
    if (fresh) {
      QK.countUp($("#resPts"), 0, r.points, 800);
      if (navigator.vibrate) navigator.vibrate(cls === "good" ? [30, 60, 30] : cls === "bad" ? 180 : 40);
    }
  }

  function renderStanding(v) {
    const r = v.me.rank;
    phone(
      `
      ${header(v)}
      <div class="center-msg fade-up">
        <div class="eyebrow">Tussenstand</div>
        <div class="rank-big">${r}<sup>e</sup></div>
        <p class="muted">van ${v.me.n} spelers</p>
        ${r > 1 && v.ahead > 0 ? `<p class="ahead">Nog <b>${v.ahead.toLocaleString("nl-NL")}</b> punten tot de nummer ${r - 1}</p>` : r === 1 ? `<p class="ahead">Jij staat bovenaan! 👑</p>` : ""}
        ${v.me.streak >= 2 ? `<div class="streak">🔥 ${v.me.streak} op rij</div>` : ""}
      </div>`,
      "ph-standing"
    );
  }

  function renderFinal(v) {
    const r = v.me.rank;
    const medal = r === 1 ? "🥇" : r === 2 ? "🥈" : r === 3 ? "🥉" : "🎄";
    const final = v.phase === "final";
    phone(
      `
      ${header(v)}
      <div class="center-msg fade-up final-m ${r <= 3 ? "podium-m" : ""}">
        <div class="eyebrow">${final ? "Eindstand" : "De finale"}</div>
        ${
          final || r > 3
            ? `<div class="big-emoji">${medal}</div><div class="rank-big">${r}<sup>e</sup></div><p class="muted">van ${v.me.n} spelers</p>
               <div class="final-stats"><div><b>${v.me.score.toLocaleString("nl-NL")}</b><small>punten</small></div><div><b>${v.correctCount}</b><small>goed</small></div><div><b>${v.bestStreak}</b><small>beste reeks</small></div></div>`
            : `<div class="big-emoji pulse">🥁</div><h2 class="display sm">Kijk naar het scherm…</h2>`
        }
        ${final ? `<p class="muted thanks">Fijne feestdagen! ✦</p>` : ""}
      </div>`,
      "ph-final"
    );
    if (final && r <= 3 && P.lastResultKey !== "final") {
      P.lastResultKey = "final";
      QK.confetti({ duration: 2500 });
    }
  }

  QK.Player = { boot, _P: P, parseNumber };
})();
