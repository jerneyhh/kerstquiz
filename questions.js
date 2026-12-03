/* ==========================================================================
   DE KERSTQUIZ — VRAGEN
   ==========================================================================
   Dit is het enige bestand dat je hoeft aan te passen.

   Algemene velden per vraag:
     type      : "meerkeuze" | "waarnietwaar" | "foto" | "open" | "schatting"
                 | "volgorde" | "slider" | "wie" | "onthulling"
     vraag     : de vraag (tekst)
     emoji     : (optioneel) grote emoji bij de vraag op de tv
     afbeelding: (optioneel) pad naar een foto, bijv. "images/oma-1998.jpg"
     tijd      : (optioneel) seconden om te antwoorden (standaard 20)
     dubbel    : (optioneel) true = dubbele punten
     uitleg    : (optioneel) korte tekst die bij de uitslag op de tv verschijnt

   Per type:
     meerkeuze    antwoorden: ["A", "B", "C", "D"] (2 t/m 4)
                  juist: 0-gebaseerd nummer (0 = eerste) óf de tekst van het juiste antwoord
     waarnietwaar juist: true of false
     foto         afbeelding + óf (antwoorden + juist) óf geaccepteerd (open antwoord)
     open         geaccepteerd: ["Rudolf", "Rudolph"]  (hoofdletters, accenten,
                  lidwoorden en kleine typfouten maken niet uit)
     schatting    juist: 1843, eenheid: "km" (optioneel),
                  marge: (optioneel) hoe ver je ernaast mag zitten voor nog punten
     volgorde     items: ["eerste", "tweede", "derde", ...] — in de JUISTE volgorde;
                  de app hussel ze zelf. labelBoven / labelOnder (optioneel)
     slider       min, max, juist, stap (optioneel), eenheid (optioneel), marge (optioneel)
     wie          alleen de vraag — spelers stemmen op elkaar
     onthulling   afbeelding + óf (antwoorden + juist) óf geaccepteerd.
                  effect: "wazig" (standaard) | "zoom" | "puzzel" | "blokjes"
                  zoomOp: [x, y] in procenten — waar de zoom begint (alleen bij "zoom")
                  effectTijd: seconden die het effect duurt (standaard bijna de hele timer)
                  Sneller goed = meer punten.

   Extra:
     juist: "alle" of juist: [0, 2]  → meerdere goede antwoorden (meerkeuze)
     ronde: "Naam"                    → zet bij de EERSTE vraag van een ronde
     tussenstand: true                → na deze vraag komt de tussenstand
   ========================================================================== */

window.QUIZ = {
  titel: "De Mo Hutso Kerstquiz",
  ondertitel: "Kerst 2026",

  instellingen: {
    standaardTijd: 20,
    aftellen: 4,
    publiekeUrl: "",
  },

  vragen: [
    /* ============ RONDE 1 — WIE VAN ONS…? ============ */
    { ronde: "Wie van ons…?", type: "wie", vraag: "Wie van ons zou als eerste gecanceld worden als diegene beroemd was?" },
    { type: "wie", vraag: "Wie van ons wordt als eerste levenslang verbannen bij Mr Chi? 🍣" },
    { type: "wie", vraag: "Wie van ons heeft de meest verontrustende zoekgeschiedenis? 🔍" },
    { type: "wie", vraag: "Wie van ons gaat als eerste dood in een zombie-apocalyps?" },
    { type: "wie", vraag: "Wie van ons heeft Pim het hardst nodig als personal trainer? 💪", tussenstand: true },

    /* ============ RONDE 2 — OVER ONS ============ */
    {
      ronde: "Over ons",
      type: "meerkeuze",
      vraag: "Is Keanu homo?",
      emoji: "🏳️‍🌈",
      antwoorden: ["Ja", "Keanu is homo", "Ik wil Keanu", "Joyce is lekker"],
      juist: "alle",
    },
    {
      type: "meerkeuze",
      vraag: "Caitlyn is grafisch vormgever bij een bedrijf dat sauna's verkoopt. Wat verhuurt een ander label van hetzelfde bedrijf?",
      emoji: "🧖",
      antwoorden: ["Hotelkamers per uur", "Hottubs voor festivals", "Saunapakken", "Romantische boomhutten"],
      juist: "Hotelkamers per uur",
    },
    {
      type: "meerkeuze",
      vraag: "Wat is de DJ-naam van Jonah?",
      emoji: "🎧",
      antwoorden: ["Solidek", "Soliddick", "Solid Snake", "DJ Doorpraat"],
      juist: "Soliddick",
    },
    {
      type: "meerkeuze",
      vraag: "Bij wie kunnen Tim en Jean (als ze hun best doen) naar binnen gluren vanuit hun nieuwe appartement?",
      emoji: "🔭",
      antwoorden: ["Thomas", "Kenly", "Bas en Caitlyn", "Keanu en Joyce"],
      juist: "Thomas",
    },
    {
      type: "meerkeuze",
      vraag: "In welke musical speelde Tessa mee, en wat was haar rol?",
      emoji: "🎭",
      antwoorden: [
        "Een zwangere vrouw in Hair",
        "Joyce in 'Keanu: Eindelijk een Baan'",
        "Achtergronddanseres in 'Soliddick: The Musical'",
        "Mr Chi in 'All You Can Eat'",
      ],
      juist: "Een zwangere vrouw in Hair",
    },
    {
      type: "meerkeuze",
      vraag: "Hoe zwaar is Max zijn slurf?",
      emoji: "🐘",
      antwoorden: ["80% van zijn lichaamsgewicht", "6,7 kilo 🤲", "Ongeveer één Jaap", "Zwaarder dan de gestolen motor van Thomas"],
      juist: "80% van zijn lichaamsgewicht",
      tussenstand: true,
    },

    /* ============ RONDE 3 — FOTORONDE ============ */
    {
      ronde: "Fotoronde: wie is dit?",
      type: "foto",
      vraag: "Wie is dit?",
      afbeelding: "images/foto-11.jpg",
      geaccepteerd: ["Keanu"],
      tijd: 25,
    },
    {
      type: "onthulling",
      effect: "zoom",
      zoomOp: [43, 39],
      vraag: "Van wie is deze close-up?",
      afbeelding: "images/foto-12.jpg",
      geaccepteerd: ["Tim"],
      tijd: 25,
    },
    {
      type: "onthulling",
      effect: "puzzel",
      effectTijd: 15,
      vraag: "Wie is dit?",
      afbeelding: "images/foto-13.jpg",
      geaccepteerd: ["Thomas"],
      tijd: 30,
    },
    {
      type: "foto",
      vraag: "Wie zie je hier?",
      afbeelding: "images/foto-14.jpg",
      geaccepteerd: ["Jerney"],
      tijd: 25,
    },
    {
      type: "onthulling",
      effect: "blokjes",
      effectTijd: 15,
      vraag: "Who is this queen? 👑",
      afbeelding: "images/foto-15.jpg",
      geaccepteerd: ["Jonah", "Johan", "Soliddick"],
      tijd: 30,
      tussenstand: true,
    },

    /* ============ RONDE 4 — SCHATTEN EN SCHUIVEN ============ */
    {
      ronde: "Schatten en schuiven",
      type: "volgorde",
      vraag: "In welke volgorde kwamen deze mensen in de Mo Hutso-groep?",
      items: ["Jerney", "Caitlyn", "Lotte", "Nanda"],
      labelBoven: "Eerst erbij",
      labelOnder: "Laatst erbij",
      tijd: 30,
    },
    {
      type: "schatting",
      vraag: "Hoeveel geld staat er op de bank bij Kenly?",
      emoji: "💰",
      juist: 100000,
      eenheid: "euro",
      marge: 80000,
      tijd: 25,
    },
    {
      type: "slider",
      vraag: "Hoeveel jaar zat Keanu thuis voordat hij eindelijk een baan vond?",
      emoji: "🛋️",
      min: 0,
      max: 10,
      stap: 1,
      juist: 6,
      eenheid: "jaar",
      marge: 4,
    },
    {
      type: "slider",
      vraag: "Hoeveel procent van de tijd praat Jonah door iemand anders heen?",
      emoji: "🗣️",
      uitleg: "SIX SEVEN 🤲 — natuurlijk is het 67.",
      min: 0,
      max: 100,
      stap: 1,
      juist: 67,
      eenheid: "%",
      marge: 35,
      tussenstand: true,
    },

    /* ============ RONDE 5 — DE FINALE ============ */
    {
      ronde: "De finale",
      type: "meerkeuze",
      vraag: "Hoe heet de eigenaar van het restaurant waar de boys jaarlijks eten?",
      emoji: "🍣",
      antwoorden: ["Mr Chi", "Mr Chu", "Meneer Chi Sr.", "Chef Chi"],
      juist: "Mr Chi",
    },
    {
      type: "foto",
      vraag: "Hoe noemden we deze baard van Bas?",
      afbeelding: "images/foto-21.jpg",
      geaccepteerd: ["Allah akbar baard", "Allahu akbar baard", "Allahu akbar", "Allah akbar", "Terroristenbaard"],
      tijd: 30,
    },
    {
      type: "foto",
      vraag: "Wie maakte deze meme, en wie staat erop?",
      afbeelding: "images/foto-22.jpg",
      antwoorden: [
        "Gemaakt door Thomas, op de foto Jeremy",
        "Gemaakt door Jeremy, op de foto Thomas",
        "Gemaakt door Jonah, op de foto Jeremy",
        "Gemaakt door Thomas, op de foto Kenly",
      ],
      juist: 0,
      tijd: 25,
    },
    {
      type: "meerkeuze",
      vraag: "Waarom gaan Bas en Cait op 13 oktober 2028 trouwen?",
      afbeelding: "images/foto-23.jpg",
      antwoorden: ["Omdat het vrijdag de 13e is", "Omdat Keanu dan pas verlof heeft", "Omdat Joyce dan pas kan", "Omdat GTA 6 dan hopelijk uit is"],
      juist: "Omdat het vrijdag de 13e is",
      dubbel: true,
    },
  ],
};
