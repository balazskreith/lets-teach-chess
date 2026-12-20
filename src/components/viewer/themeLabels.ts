const THEME_LABEL_OVERRIDES: Record<string, string> = {
  mateIn1: "Mate in 1",
  mateIn2: "Mate in 2",
  mateIn3: "Mate in 3",
  mateIn4: "Mate in 4",
  mateIn5: "Mate in 5",
  pillsburysMate: "Pillsbury's mate",
  morphysMate: "Morphy's mate",
  anastasiaMate: "Anastasia's mate",
  bodenMate: "Boden's mate",
  swallowstailMate: "Swallow's tail mate",
  superGM: "Super GM",
  xRayAttack: "X-ray attack",
  attackingF2F7: "Attacking f2/f7",
  enPassant: "En passant",
  underPromotion: "Underpromotion",
  collinear: "Collinear (legacy)",
};

export function getThemeLabel(slug: string, fallback: string): string {
  return THEME_LABEL_OVERRIDES[slug] ?? fallback;
}