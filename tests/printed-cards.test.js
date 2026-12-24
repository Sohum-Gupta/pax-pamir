// What is printed on the 100 court cards, read off the publisher's card fronts by
// eye and typed in without looking at data/cards.json. Each line has the number,
// suit and rank, region, patriot and prize, impact icons from top to bottom, and
// actions.
import assert from "node:assert/strict";
import { test } from "node:test";
import { CARDS } from "../game/data.js";

const PRINTED = `
1 I3 K zR sss m
2 I2 K zR ssaM xm
3 I2 K pA ssaM x
4 I1 K zA s gm
5 P1 K zA t b
6 P1 K pA tas bx
7 P2 K - ttas -
8 E2 K - rrsP t
9 E1 K - r tm
10 E1 K zA rM by
11 E2 K pA rr tg
12 E3 K - rrra g
13 E2 K zR rr tm
14 E2 K - rrL gb
15 M1 K - a y
16 M1 K - a ty
17 M1 K - a b
18 I1 U - s gy
19 I2 U pBzR ssE my
20 I1 U pBzR sE gm
21 I2 U zA ss m
22 I1 U pBzR sP mg
23 I1 U pBzR sE xm
24 P2 U - tta y
25 P1 U pAzB t t
26 P1 U zA ta y
27 P1 U - tL b
28 E1 U zA rs tb
29 E2 U - rr tm
30 E1 U - rsL tg
31 M1 U - aI ty
32 M3 U pBzA aaa m
33 M2 U - aa xg
34 M1 U zB aE xmy
35 M2 U - aaP xm
36 M1 U pBzA aI xy
37 M1 U pBzA aP xm
38 M2 U zB aa x
39 I1 D - s mx
40 I2 D pBzA ssL tm
41 I2 D - ss b
42 P1 D pAzA tLE b
43 P1 D zA ta x
44 P1 D zR ta bt
45 P1 D - ta yg
46 E2 D - rrLI g
47 E2 D zR rra gm
48 E1 D - rP mb
49 E1 D - rP tb
50 M2 D pBzR aa xm
51 M1 D pBzR a x
52 M1 D - aP xt
53 M2 D zR aas y
54 I1 H - sL t
55 P1 H - ta xtm
56 P2 H zA ttP y
57 P1 H zB t ym
58 P1 H pA tE gb
59 M2 H - aa yx
60 M1 H zR a tgx
61 E2 H - rr t
62 E1 H - rP gb
63 E3 H - rrr m
64 E2 H - rrsM t
65 E1 H - ra xtm
66 E2 H zA rra x
67 E2 H - r mg
68 I2 P - ssa t
69 I2 P pRzB ss xm
70 I2 P pRzA ss m
71 I1 P pBzA s mg
72 I2 P zR ss m
73 I1 P zB sM bx
74 P1 P pAzR tI yx
75 P1 P - ta tx
76 P2 P - ttI -
77 P1 P - taI by
78 E2 P - rrLI b
79 E1 P zB rsL tm
80 E1 P pBzR rL tb
81 E2 P pRzB rrL tb
82 M2 P - aaI gx
83 M1 P - as t
84 M2 P pRzA aaE x
85 I1 T zB sLE gb
86 I2 T pR ss mb
87 I1 T pR s mgb
88 I1 T pB s mg
89 I1 T pR s myx
90 P1 T zB t ty
91 P1 T zR tas y
92 P1 T zB tsM xtm
93 P2 T zB tt xy
94 E1 T zB rsL ty
95 E1 T pRzA r tm
96 E2 T zB rr tm
97 M1 T - aI b
98 M3 T zB aaa g
99 M1 T pRzB as x
100 M2 T pRzB aa x
`;
const suit = {
  P: "political",
  I: "intelligence",
  E: "economic",
  M: "military",
};
const region = {
  K: "kabul",
  U: "punjab",
  D: "kandahar",
  H: "herat",
  P: "persia",
  T: "transcaspia",
};
const side = { A: "afghan", B: "british", R: "russian" };
const icon = {
  s: "spy",
  t: "tribe",
  a: "army",
  r: "road",
  L: "leverage",
  ...Object.fromEntries(
    Object.entries(suit).map(([k, name]) => [k, `favored-${name}`]),
  ),
};
const action = {
  t: "tax",
  g: "gift",
  b: "build",
  m: "move",
  y: "betray",
  x: "battle",
};

test("the card data matches the printed cards", () => {
  const lines = PRINTED.trim().split("\n");
  assert.equal(lines.length, 100);
  for (const line of lines) {
    const [id, kind, place, loyalty, icons, actions] = line.split(" ");
    const card = CARDS[id];
    assert.deepEqual(
      {
        suit: card.suit,
        rank: card.rank,
        region: card.region,
        patriot: card.patriot,
        prize: card.prize,
        icons: card.impactIcons,
        actions: [...card.actions].sort(),
      },
      {
        suit: suit[kind[0]],
        rank: Number(kind[1]),
        region: region[place],
        patriot: side[/p(.)/.exec(loyalty)?.[1]] ?? null,
        prize: side[/z(.)/.exec(loyalty)?.[1]] ?? null,
        icons: [...icons].map((x) => icon[x]),
        actions: [...actions]
          .filter((x) => x !== "-")
          .map((x) => action[x])
          .sort(),
      },
      `${id} ${card.name}`,
    );
  }
});
