// The shapes of the API's JSON responses, as the web pages see them.
//
// The UI may not import anything from api/ (an ESLint rule keeps the two halves apart, so the
// web pages are just one client of the API, like a mobile app would be). So these types are
// written out again here, by hand. The source of truth is api/routes/public-schemas.ts and the
// OpenAPI description at /api/v1/openapi.json; if the API changes, change this file to match.

export type RoundKind = "open" | "semi" | "final";
export type RoundStatus = "upcoming" | "live" | "closed" | "finalized";

export type PublicClimber = {
  bib: number;
  firstName: string;
  lastName: string;
  club: string | null;
  category: string; // category code, e.g. "women"
};

export type EditionSummary = {
  year: number;
  name: string;
  status: "active" | "finalized";
  isCurrent: boolean;
};

export type EditionList = { editions: EditionSummary[] };

export type CategoryInfo = { code: string; nameEn: string; nameTr: string };

export type RoundInfo = {
  kind: RoundKind;
  sequence: number;
  status: RoundStatus;
  startsAt: string | null;
  endsAt: string | null;
  advanceCount: number | null;
  potPoints: number | null;
  flashBonusMultiplier: number | null;
};

export type EditionDetail = EditionSummary & {
  registrationOpensAt: string | null;
  registrationClosesAt: string | null;
  categories: CategoryInfo[];
  rounds: RoundInfo[];
};

export type LeaderboardEntry = {
  rank: number;
  climber: PublicClimber;
  score: number;
  tops: number;
  flashes: number | null; // open round only
  zones: number | null; // semi/final only
  topAttempts: number | null; // semi/final only
  zoneAttempts: number | null; // semi/final only
  advanced: boolean;
};

export type RoundLeaderboard = {
  year: number;
  round: { kind: RoundKind; status: RoundStatus };
  provisional: boolean;
  categories: { code: string; entries: LeaderboardEntry[] }[];
};

export type OverallLeaderboard = {
  year: number;
  provisional: boolean;
  categories: {
    code: string;
    entries: { rank: number; climber: PublicClimber; lastRound: RoundKind }[];
  }[];
};

export type BoulderStats = {
  label: string;
  color: string | null;
  tops: number;
  flashes: number;
  zones: number | null; // semi/final only
  value: number | null; // open round only
};

export type RoundBoulders = {
  year: number;
  round: { kind: RoundKind; status: RoundStatus };
  categories: { code: string; boulders: BoulderStats[] }[];
};

// "flash" / "top" in the open round; "top" / "zone" / "none" in semi/final.
export type BoulderResultKind = "flash" | "top" | "zone" | "none";

export type BoulderDetail = {
  year: number;
  label: string;
  color: string | null;
  round: { kind: RoundKind; status: RoundStatus };
  category: string | null;
  categories: {
    code: string;
    tops: number;
    flashes: number;
    zones: number | null;
    value: number | null;
    results: {
      climber: PublicClimber;
      result: BoulderResultKind;
      attempts: number | null;
      zoneAttempt: number | null;
      topAttempt: number | null;
      points: number;
    }[];
  }[];
};

export type CompetitorList = {
  year: number;
  categories: { code: string; climbers: PublicClimber[] }[];
};

export type CompetitorDetail = {
  year: number;
  climber: PublicClimber;
  rounds: {
    kind: RoundKind;
    status: RoundStatus;
    provisional: boolean;
    rank: number;
    score: number;
    tops: number;
    flashes: number | null;
    zones: number | null;
    topAttempts: number | null;
    zoneAttempts: number | null;
    advanced: boolean;
    boulders: {
      label: string;
      color: string | null;
      result: BoulderResultKind;
      attempts: number | null;
      zoneAttempt: number | null;
      topAttempt: number | null;
      points: number;
    }[];
  }[];
};
