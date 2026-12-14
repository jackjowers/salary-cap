import type { Board, Column, Item } from "./types";

export const slug = (s: string) =>
  s
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .trim()
    .replace(/ /g, "-");

type Tiers = Record<number, string[]>;
type Grid = { columns: string[]; tiers: Tiers; bench: Tiers };

function gridBoard(id: string, title: string, noun: string, grid: Grid): Board {
  const columns: Column[] = grid.columns.map((label) => ({ id: slug(label), label }));
  const toItems = (tiers: Tiers): Item[] =>
    Object.entries(tiers).flatMap(([price, names]) =>
      names.map((name, i) => ({
        id: `${id}-${slug(name)}`,
        name,
        price: Number(price),
        column: columns[i].id,
        image: `/images/${id}/${slug(name)}.jpg`,
      })),
    );
  const items = toItems(grid.tiers);
  return { id, title, noun, source: "preset", columns, items, pool: [...items, ...toItems(grid.bench)] };
}

/** Draws one item per column and price from the board's pool. Always changes at least one square. */
export function shuffleBoard(board: Board, random: () => number = Math.random): Board {
  const pool = board.pool;
  if (!pool) return board;
  const current = new Set(board.items.map((i) => i.id));
  const squares = new Map<string, Item[]>();
  for (const item of pool) {
    const key = `${item.column}|${item.price}`;
    squares.set(key, [...(squares.get(key) ?? []), item]);
  }
  const groups = [...squares.values()];
  const items = groups.map((g) => g[Math.floor(random() * g.length)]);
  if (items.every((i) => current.has(i.id))) {
    const choices = groups.flatMap((g, n) => (g.length > 1 ? [n] : []));
    if (!choices.length) return board;
    const n = choices[Math.floor(random() * choices.length)];
    const others = groups[n].filter((i) => !current.has(i.id));
    items[n] = others[Math.floor(random() * others.length)];
  }
  return { ...board, items };
}

export function tiersOf(board: Board): number[] {
  return [...new Set(board.items.map((i) => i.price))].sort((a, b) => b - a);
}

export function itemsAt(board: Board, columnId: string, price: number): Item[] {
  return board.items.filter((i) => i.column === columnId && i.price === price);
}

export const PRESET_BOARDS: Board[] = [
  gridBoard("nba", "NBA", "starting five", {
    columns: ["PG", "SG", "SF", "PF", "C"],
    tiers: {
      5: ["Shai Gilgeous-Alexander", "Anthony Edwards", "Jayson Tatum", "Giannis Antetokounmpo", "Nikola Jokic"],
      4: ["Luka Doncic", "Donovan Mitchell", "LeBron James", "Evan Mobley", "Victor Wembanyama"],
      3: ["Stephen Curry", "Devin Booker", "Kevin Durant", "Paolo Banchero", "Anthony Davis"],
      2: ["Jalen Brunson", "Jalen Williams", "Jaylen Brown", "Jaren Jackson Jr.", "Alperen Sengun"],
      1: ["Cade Cunningham", "Tyler Herro", "Kawhi Leonard", "Scottie Barnes", "Chet Holmgren"],
    },
    bench: {
      5: ["Tyrese Haliburton", "Tyrese Maxey", "Franz Wagner", "Karl-Anthony Towns", "Joel Embiid"],
      4: ["Ja Morant", "Desmond Bane", "Brandon Ingram", "Jalen Johnson", "Domantas Sabonis"],
      3: ["Trae Young", "Austin Reaves", "Mikal Bridges", "Pascal Siakam", "Bam Adebayo"],
      2: ["De'Aaron Fox", "Zach LaVine", "OG Anunoby", "Lauri Markkanen", "Ivica Zubac"],
      1: ["Jamal Murray", "Jalen Green", "Cooper Flagg", "Zion Williamson", "Rudy Gobert"],
    },
  }),
  gridBoard("nfl", "NFL", "team", {
    columns: ["QB", "RB", "WR", "TE", "Defense"],
    tiers: {
      5: ["Josh Allen", "Saquon Barkley", "Ja'Marr Chase", "Trey McBride", "Myles Garrett"],
      4: ["Patrick Mahomes", "Jahmyr Gibbs", "Justin Jefferson", "Brock Bowers", "Micah Parsons"],
      3: ["Lamar Jackson", "Bijan Robinson", "Puka Nacua", "George Kittle", "T. J. Watt"],
      2: ["Joe Burrow", "Derrick Henry", "CeeDee Lamb", "Travis Kelce", "Aidan Hutchinson"],
      1: ["Jayden Daniels", "Christian McCaffrey", "Amon-Ra St. Brown", "Sam LaPorta", "Nick Bosa"],
    },
    bench: {
      5: ["Jalen Hurts", "Jonathan Taylor", "Jaxon Smith-Njigba", "Tucker Kraft", "Patrick Surtain II"],
      4: ["Baker Mayfield", "De'Von Achane", "Malik Nabers", "Mark Andrews", "Will Anderson Jr."],
      3: ["Jared Goff", "Josh Jacobs", "Nico Collins", "Dalton Kincaid", "Maxx Crosby"],
      2: ["Justin Herbert", "Kyren Williams", "A. J. Brown", "Jake Ferguson", "Fred Warner"],
      1: ["Drake Maye", "James Cook", "Drake London", "Tyler Warren", "Derek Stingley Jr."],
    },
  }),
  gridBoard("fastfood", "Fast food", "food court", {
    columns: ["Burgers", "Chicken", "Mexican", "Pizza", "Subs"],
    tiers: {
      5: ["In-N-Out Burger", "Chick-fil-A", "Chipotle", "Domino's", "Jersey Mike's"],
      4: ["Five Guys", "Raising Cane's", "Taco Bell", "Pizza Hut", "Jimmy John's"],
      3: ["Shake Shack", "Popeyes", "Qdoba", "Papa John's", "Firehouse Subs"],
      2: ["McDonald's", "Wingstop", "Moe's Southwest Grill", "Little Caesars", "Subway"],
      1: ["Wendy's", "KFC", "Del Taco", "Marco's Pizza", "Potbelly"],
    },
    bench: {
      5: ["Whataburger", "Dave's Hot Chicken", "Torchy's Tacos", "Blaze Pizza", "Capriotti's"],
      4: ["Culver's", "Bojangles", "El Pollo Loco", "Papa Murphy's", "Which Wich"],
      3: ["Steak 'n Shake", "Zaxby's", "Taco Cabana", "Round Table Pizza", "Jason's Deli"],
      2: ["Burger King", "Church's Texas Chicken", "Taco John's", "Hungry Howie's", "Penn Station"],
      1: ["Sonic Drive-In", "Slim Chickens", "Baja Fresh", "Sbarro", "Quiznos"],
    },
  }),
];
