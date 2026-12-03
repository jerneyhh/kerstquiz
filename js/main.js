/* Router: ?host → tv-scherm, ?join=CODE → speler, anders startscherm */
(function () {
  const params = new URLSearchParams(location.search);
  const isHost = params.has("host");
  document.documentElement.classList.add(isHost ? "is-host" : "is-player");
  QK.snow(document.getElementById("snow"), isHost ? 80 : 40);

  if (!window.QUIZ || !Array.isArray(window.QUIZ.vragen)) {
    document.getElementById("app").innerHTML =
      '<div class="fatal"><h1>Oeps</h1><p>questions.js kon niet worden geladen of bevat een fout. Controleer komma\'s en aanhalingstekens.</p></div>';
    return;
  }
  document.title = window.QUIZ.titel || "De Grote Kerstquiz";

  if (isHost) {
    QK.Host.boot();
  } else {
    QK.Player.boot((params.get("join") || params.get("code") || "").toUpperCase());
  }
})();
