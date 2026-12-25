/**
 * The site's own sports photos (public/images/sports, WebP). Used wherever an admin hasn't picked a picture in Admin → Content.
 * They are illustrations: no real players, clubs or league badges, so they can be used in adverts.
 */
const p = (name: string) => `/images/sports/${name}.webp?v=3`;

export const photos = {
  football: { duel: p("football-duel"), tackle: p("football-tackle"), keeper: p("football-keeper"), header: p("football-header") },
  basketball: { block: p("basketball-block"), shot: p("basketball-shot"), drive: p("basketball-drive"), post: p("basketball-post"), scramble: p("basketball-scramble") },
  tennis: { volley: p("tennis-volley"), backhand: p("tennis-backhand") },
  boxing: p("boxing"),
  swim: { butterfly: p("swim-butterfly"), freestyle: p("swim-freestyle"), start: p("swim-start"), underwater: p("swim-underwater") },
};

/** Built-in pictures are about 760px wide, so the banner shows them on its right side rather than stretched across it. */
export const isBuiltInPhoto = (src: string) => src.startsWith("/images/sports/");

/** Default photo for each sliding-banner slide, in order. */
export const bannerPhotos = [photos.football.header, photos.basketball.block, photos.tennis.volley, photos.football.keeper];

/** One card per sport in "Pick your sport". */
export const sportCards = [
  { sport: "Football", photo: photos.football.duel, line: "Match result, goals, both teams to score, correct score and more" },
  { sport: "Basketball", photo: photos.basketball.shot, line: "Winner, handicap and total points" },
  { sport: "Tennis", photo: photos.tennis.backhand, line: "Match winner, set betting and sets handicap" },
] as const;
