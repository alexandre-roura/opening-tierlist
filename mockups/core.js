// Maquette : données synthétiques + mini-moteur partagé par les 3 directions.
// Les temps de "moment fort" sont des valeurs de démo, pas des mesures.
export const TIERS = ["S", "A", "B", "C", "D"];

export const QUEUE = [
  { id: "tg1", anime: "Tokyo Ghoul", song: "unravel", artist: "TK from 凛として時雨", year: 2014, n: "OP1", src: "https://v.animethemes.moe/TokyoGhoul-OP1.webm", hi: 0, seenBy: ["Alex"] },
  { id: "aot1", anime: "L'Attaque des Titans", song: "Guren no Yumiya", artist: "Linked Horizon", year: 2013, n: "OP1", src: "https://v.animethemes.moe/ShingekiNoKyojin-OP1.webm", hi: 36, seenBy: ["Alex", "Ami"] },
  { id: "csm1", anime: "Chainsaw Man", song: "KICK BACK", artist: "Kenshi Yonezu", year: 2022, n: "OP1", src: "https://v.animethemes.moe/ChainsawMan-OP1.webm", hi: 50, seenBy: ["Ami"] },
  { id: "jjk1", anime: "Jujutsu Kaisen", song: "Kaikai Kitan", artist: "Eve", year: 2020, n: "OP1", src: "https://v.animethemes.moe/JujutsuKaisen-OP1.webm", hi: 44, seenBy: ["Alex", "Ami"] },
  { id: "ds1", anime: "Demon Slayer", song: "Gurenge", artist: "LiSA", year: 2019, n: "OP1", src: "https://v.animethemes.moe/KimetsuNoYaiba-OP1.webm", hi: 55, seenBy: ["Alex"] },
  { id: "ns3", anime: "Naruto Shippuden", song: "Blue Bird", artist: "Ikimono-gakari", year: 2008, n: "OP3", src: "https://v.animethemes.moe/NarutoShippuuden-OP3.webm", hi: 42, seenBy: ["Alex", "Ami"] },
];

// Déjà classés (synthétique) : montre la tier list en cours de partie.
export const RANKED = {
  S: [
    { anime: "Neon Genesis Evangelion", song: "A Cruel Angel's Thesis", year: 1995 },
    { anime: "Cowboy Bebop", song: "Tank!", year: 1998 },
    { anime: "Fullmetal Alchemist: B.", song: "again", year: 2009 },
    { anime: "Naruto Shippuden", song: "Silhouette", year: 2014 },
  ],
  A: [
    { anime: "Death Note", song: "the WORLD", year: 2006 },
    { anime: "Oshi no Ko", song: "Idol", year: 2023 },
    { anime: "Steins;Gate", song: "Hacking to the Gate", year: 2011 },
    { anime: "GTO", song: "Driver's High", year: 1999 },
    { anime: "One Piece", song: "We Are!", year: 1999 },
    { anime: "Naruto", song: "Haruka Kanata", year: 2003 },
  ],
  B: [
    { anime: "My Hero Academia", song: "Peace Sign", year: 2017 },
    { anime: "Code Geass", song: "COLORS", year: 2006 },
    { anime: "One Piece", song: "We Go!", year: 2011 },
    { anime: "Naruto Shippuden", song: "Sign", year: 2011 },
    { anime: "One Piece", song: "Hope", year: 2017 },
  ],
  C: [
    { anime: "Sword Art Online", song: "crossing field", year: 2012 },
    { anime: "Fire Force", song: "Inferno", year: 2019 },
    { anime: "One Piece", song: "Over the Top", year: 2019 },
  ],
  D: [{ anime: "Kekkai Sensen", song: "Sugar Song to Bitter Step", year: 2015 }],
};

// Visuels AniList (couverture de l'anime) — en vrai on prendra une image par OP.
export const COVERS = {
  "Tokyo Ghoul": "https://s4.anilist.co/file/anilistcdn/media/anime/cover/medium/b20605-k665mVkSug8D.jpg",
  "L'Attaque des Titans": "https://s4.anilist.co/file/anilistcdn/media/anime/cover/medium/bx16498-buvcRTBx4NSm.jpg",
  "Chainsaw Man": "https://s4.anilist.co/file/anilistcdn/media/anime/cover/medium/bx127230-DdP4vAdssLoz.png",
  "Jujutsu Kaisen": "https://s4.anilist.co/file/anilistcdn/media/anime/cover/medium/bx113415-LHBAeoZDIsnF.jpg",
  "Demon Slayer": "https://s4.anilist.co/file/anilistcdn/media/anime/cover/medium/bx101922-WBsBl0ClmgYL.jpg",
  "Naruto Shippuden": "https://s4.anilist.co/file/anilistcdn/media/anime/cover/medium/bx1735-kGfVm0YqCPcu.png",
  "Neon Genesis Evangelion": "https://s4.anilist.co/file/anilistcdn/media/anime/cover/medium/bx30-AI1zr74Dh4ye.jpg",
  "Cowboy Bebop": "https://s4.anilist.co/file/anilistcdn/media/anime/cover/medium/bx1-GCsPm7waJ4kS.png",
  "Fullmetal Alchemist: B.": "https://s4.anilist.co/file/anilistcdn/media/anime/cover/medium/bx5114-nSWCgQlmOMtj.jpg",
  "Death Note": "https://s4.anilist.co/file/anilistcdn/media/anime/cover/medium/bx1535-kUgkcrfOrkUM.jpg",
  "Oshi no Ko": "https://s4.anilist.co/file/anilistcdn/media/anime/cover/medium/bx150672-WqmmwZ4nMzAy.png",
  "Steins;Gate": "https://s4.anilist.co/file/anilistcdn/media/anime/cover/medium/bx9253-tIUXF2gfU8Sg.jpg",
  "GTO": "https://s4.anilist.co/file/anilistcdn/media/anime/cover/medium/bx245-NcQAyTipUMeO.jpg",
  "My Hero Academia": "https://s4.anilist.co/file/anilistcdn/media/anime/cover/medium/bx21459-nYh85uj2Fuwr.jpg",
  "Code Geass": "https://s4.anilist.co/file/anilistcdn/media/anime/cover/medium/bx1575-hsmWM2ydNm1m.jpg",
  "One Piece": "https://s4.anilist.co/file/anilistcdn/media/anime/cover/medium/bx21-ELSYx3yMPcKM.jpg",
  "Sword Art Online": "https://s4.anilist.co/file/anilistcdn/media/anime/cover/medium/bx11757-SxYDUzdr9rh2.jpg",
  "Fire Force": "https://s4.anilist.co/file/anilistcdn/media/anime/cover/medium/bx105310-2PKUvoaA6fTn.jpg",
  "Kekkai Sensen": "https://s4.anilist.co/file/anilistcdn/media/anime/cover/medium/bx20727-jgVnxLCHAKqZ.jpg",
  "Naruto": "https://s4.anilist.co/file/anilistcdn/media/anime/cover/medium/bx20-dE6UHbFFg1A5.jpg"
};
export const cover = (anime) => COVERS[anime] ?? "";

export const TOTAL = 200;
export const CLIP = 25; // secondes d'extrait

export function createGame({ video, onChange }) {
  const state = {
    i: 0,
    mode: "clip", // "clip" | "full"
    ranked: structuredClone(RANKED),
    done: 87,
    last: null,
  };
  const cur = () => QUEUE[state.i % QUEUE.length];
  if (new URLSearchParams(location.search).has("mute")) video.muted = true; // ?mute : tests sans le son

  // Autoplay : si le navigateur refuse le son sans geste, on lance en muet
  // et on rétablit le son au premier clic / touche.
  function start() {
    video.play().catch(() => {
      video.muted = true;
      video.play().catch(() => {});
      const unmute = () => { if (!location.search.includes("mute")) video.muted = false; removeEventListener("pointerdown", unmute); removeEventListener("keydown", unmute); };
      addEventListener("pointerdown", unmute);
      addEventListener("keydown", unmute);
    });
  }

  let load = function () {
    const op = cur();
    video.src = op.src;
    video.currentTime = state.mode === "clip" ? op.hi : 0;
    start();
    onChange(state, op);
  };
  window.addEventListener("message", (e) => {
    if (e.data === "pause") video.pause();
    if (e.data === "play") start();
  });
  // Position de départ appliquée une seule fois, quand la vidéo est prête
  let startAt = null;
  const _load = load;
  load = function () { state.clipPos = null; startAt = state.mode === "clip" ? cur().hi : 0; _load(); };
  video.addEventListener("loadedmetadata", () => {
    if (startAt != null) { video.currentTime = startAt; startAt = null; }
  });
  // En extrait, on boucle seulement quand la lecture sort de la fenêtre par la fin
  // (si on était dedans) : changer de mode ou chercher ailleurs garde la position.
  let prev = 0;
  video.addEventListener("timeupdate", () => {
    const op = cur(), end = op.hi + CLIP, t = video.currentTime;
    if (state.mode === "clip" && prev >= op.hi && prev <= end && t > end && t - prev < 2) video.currentTime = op.hi;
    prev = video.currentTime;
    onChange(state, op, true);
  });

  const range = () => {
    const op = cur();
    return state.mode === "clip"
      ? [op.hi, Math.min(op.hi + CLIP, video.duration || op.hi + CLIP)]
      : [0, video.duration || 0];
  };

  const api = {
    state,
    cur,
    load: () => load(),
    rank(tier) {
      const op = cur();
      state.ranked[tier].unshift({ anime: op.anime, song: op.song, year: op.year, fresh: true });
      state.last = { tier, op };
      state.done++;
      state.i++;
      load();
    },
    skip() { state.i++; load(); },
    // Changer de version garde la position. Retour à l'extrait : si on est sorti
    // de sa fenêtre en complet, on reprend là où l'extrait s'était arrêté.
    setMode(m) {
      const op = cur(), t = video.currentTime, end = op.hi + CLIP;
      if (state.mode === "clip") state.clipPos = t;
      if (m === "clip" && (t < op.hi || t > end)) video.currentTime = prev = state.clipPos ?? op.hi;
      state.mode = m;
      onChange(state, op);
    },
    toggle() { video.paused ? video.play() : video.pause(); onChange(state, cur()); },
    range,
    // Position dans la barre (0..1) selon la version affichée
    clipProgress() {
      const [a, b] = range();
      return b > a ? Math.min(1, Math.max(0, (video.currentTime - a) / (b - a))) : 0;
    },
    seekFrac(f) {
      const [a, b] = range();
      video.currentTime = prev = a + Math.min(1, Math.max(0, f)) * (b - a);
    },
  };

  window.addEventListener("keydown", (e) => {
    if (e.target.closest("input,textarea,[role=slider]")) return;
    const k = e.key.toUpperCase();
    const idx = ["1", "2", "3", "4", "5"].indexOf(k);
    if (TIERS.includes(k)) api.rank(k);
    else if (idx >= 0) api.rank(TIERS[idx]);
    else if (e.key === " ") { e.preventDefault(); api.toggle(); }
    else if (e.key === "ArrowRight") api.skip();
    else if (k === "F") api.setMode(state.mode === "clip" ? "full" : "clip");
  });

  return api;
}

export const fmt = (s) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, "0")}`;
