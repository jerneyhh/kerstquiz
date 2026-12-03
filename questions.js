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
                  De foto begint wazig en wordt scherper. Sneller = meer punten.
   ========================================================================== */

window.QUIZ = {
  titel: "De Grote Kerstquiz",
  ondertitel: "Kerst 2026",

  instellingen: {
    standaardTijd: 20,        // seconden per vraag als je geen 'tijd' opgeeft
    tussenstandElke: 5,       // na hoeveel vragen een tussenstand
    aftellen: 4,              // seconden dat de vraag op tv staat voordat je mag antwoorden
    // Optioneel: vaste link voor de QR-code (handig als je lokaal test).
    // Laat leeg om automatisch de huidige pagina te gebruiken.
    publiekeUrl: "",
  },

  vragen: [
    {
      type: "meerkeuze",
      vraag: "Uit welk land komt de traditie van de kerstboom oorspronkelijk?",
      emoji: "🎄",
      antwoorden: ["Duitsland", "Noorwegen", "Engeland", "Finland"],
      juist: 0,
      tijd: 20,
    },
    {
      type: "waarnietwaar",
      vraag: "Sinterklaas is de inspiratie voor de Amerikaanse Santa Claus.",
      emoji: "🎅",
      juist: true,
      tijd: 15,
    },
    {
      type: "open",
      vraag: "Hoe heet het rendier met de rode neus?",
      emoji: "🦌",
      geaccepteerd: ["Rudolf", "Rudolph"],
      tijd: 25,
    },
    {
      type: "schatting",
      vraag: "Hoeveel kerstbomen worden er jaarlijks in Nederland verkocht?",
      emoji: "🌲",
      juist: 2200000,
      eenheid: "bomen",
      marge: 1500000,
      tijd: 25,
    },
    {
      type: "wie",
      vraag: "Wie van ons eet stiekem de meeste kerstkransjes uit de boom?",
      tijd: 20,
    },
    {
      type: "volgorde",
      vraag: "Zet deze kerstfilms op volgorde van verschijnen — oudste eerst.",
      items: ["It's a Wonderful Life", "Home Alone", "Love Actually", "The Polar Express"],
      labelBoven: "Oudst",
      labelOnder: "Nieuwst",
      tijd: 30,
    },
    {
      type: "foto",
      vraag: "Wat zie je hier?",
      afbeelding: "images/voorbeeld-ster.svg",
      antwoorden: ["Kerstster", "Zeester", "Sneeuwvlok", "Vuurwerk"],
      juist: "Kerstster",
      tijd: 20,
    },
    {
      type: "slider",
      vraag: "In welk jaar verscheen 'All I Want for Christmas Is You' van Mariah Carey?",
      emoji: "🎤",
      min: 1980,
      max: 2010,
      stap: 1,
      juist: 1994,
      marge: 8,
      tijd: 20,
    },
    {
      type: "onthulling",
      vraag: "Welk kerstsymbool wordt langzaam zichtbaar?",
      afbeelding: "images/voorbeeld-bal.svg",
      geaccepteerd: ["Kerstbal", "Bal", "Kerstbal ornament", "Ornament"],
      tijd: 25,
    },
    {
      type: "meerkeuze",
      vraag: "Finale-vraag! Wat is het populairste kerstdiner in Nederland?",
      emoji: "🍽️",
      antwoorden: ["Gourmetten", "Kalkoen", "Fondue", "Rollade"],
      juist: "Gourmetten",
      tijd: 20,
      dubbel: true,
      uitleg: "Gourmetten staat al jaren bovenaan het Nederlandse kerstmenu.",
    },
  ],
};
