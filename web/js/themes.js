export const ROLE_MAP = {
  K: "king",
  Q: "queen",
  R: "rook",
  B: "bishop",
  N: "knight",
  P: "pawn",
};

export const SPRITE_EXTENSIONS = ["png", "webp", "jpeg", "jpg"];

export const THEMES = {
  original: {
    light_name: "Rebels",
    dark_name: "Empire",
    light_aliases: ["rebel", "rebels", "light", "white"],
    dark_aliases: ["empire", "imperial", "dark", "black"],
    characters: {
      "light_K": "Luke Skywalker",
      "light_Q": "Princess Leia",
      "light_R": "Chewbacca",
      "light_B": "Obi-Wan Kenobi",
      "light_N": "Han Solo",
      "light_P": "Rebel Trooper",
      "dark_K": "Emperor Palpatine",
      "dark_Q": "Darth Vader",
      "dark_R": "AT-AT Walker",
      "dark_B": "Grand Moff Tarkin",
      "dark_N": "Boba Fett",
      "dark_P": "Stormtrooper",
    },
  },
  clone_wars: {
    light_name: "Republic",
    dark_name: "Separatists",
    light_aliases: ["republic", "clone", "clones", "gar", "light", "white"],
    dark_aliases: [
      "separatist", "separatists", "seperatist", "seperatists",
      "sep", "cis", "droid", "dark", "black",
    ],
    characters: {
      "light_K": "Anakin Skywalker",
      "light_Q": "Ahsoka Tano",
      "light_R": "Yoda",
      "light_B": "Obi-Wan Kenobi",
      "light_N": "Mace Windu",
      "light_P": "Clone Trooper",
      "dark_K": "Count Dooku",
      "dark_Q": "Darth Maul",
      "dark_R": "General Grievous",
      "dark_B": "Bossk",
      "dark_N": "Jango Fett",
      "dark_P": "Battle Droid",
    },
  },
};

export const DEFAULT_THEME = "original";

export const ENDGAME_MESSAGES = {
  "original_light": {
    title: "THE REBELLION ENDURES",
    body:
      "The Rebel Alliance has shattered the grip of the\n" +
      "Galactic Empire. A new hope rises across the stars,\n" +
      "and freedom returns to a galaxy long enslaved.",
  },
  "original_dark": {
    title: "THE EMPIRE TRIUMPHANT",
    body:
      "The Galactic Empire has crushed the Rebel Alliance.\n" +
      "Order is restored across the galaxy by the iron will\n" +
      "of the Emperor. The Sith reign unopposed.",
  },
  "clone_wars_light": {
    title: "THE REPUBLIC PREVAILS",
    body:
      "The Galactic Republic has defeated the Separatist\n" +
      "Confederacy. The Jedi Order safeguards peace across\n" +
      "the Outer Rim — the long war is at an end.",
  },
  "clone_wars_dark": {
    title: "THE CONFEDERACY VICTORIOUS",
    body:
      "The Separatist Confederacy has broken the Republic.\n" +
      "The droid armies march unchallenged toward Coruscant\n" +
      "as the Jedi vanish into the shadows of memory.",
  },
};

export const ENDGAME_DRAW = {
  title: "AN UNEASY TRUCE",
  body:
    "Two great powers, bled white, lay down their arms.\n" +
    "Neither claims the stars. The galaxy holds its breath,\n" +
    "and waits for the next war to begin.",
};
