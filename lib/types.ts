export type Review = {
  id: string;
  rating: number | null; // 1-5
  text: string;
  author?: string;
  date?: string; // ISO YYYY-MM-DD when known, otherwise the original label
  replied?: boolean; // undefined when the source does not tell us
  replyText?: string;
  source?: string;
};

export type BusinessInfo = {
  name: string;
  category?: string;
  location?: string;
  mapsUrl?: string;
};

export type RatingDistribution = Record<"1" | "2" | "3" | "4" | "5", number>;

export type ComputedStats = {
  total: number;
  rated: number;
  avgRating: number | null;
  distribution: RatingDistribution;
  positive: number; // 4-5 stars
  neutral: number; // 3 stars
  negative: number; // 1-2 stars
  positivePct: number; // of rated reviews
  neutralPct: number;
  negativePct: number;
  repliedCount: number | null;
  responseRate: number | null; // 0-100, null when data is unavailable
  unrepliedNegative: number | null;
  dateFrom: string | null;
  dateTo: string | null;
};

export type EvidenceRef = {
  reviewId: string;
  highlight?: string;
};

export type Severity = "high" | "medium" | "low";

export type Theme = {
  title: string;
  summary: string;
  mentions: number;
  sharePct: number;
  severity?: Severity; // complaints only
  impact?: string; // complaints only: why it costs money
  fix: string;
  evidence: EvidenceRef[];
};

export type ActionItem = {
  title: string;
  detail: string;
  effort: "quick" | "medium" | "project";
  timeframe: "today" | "this-week" | "this-month";
};

export type RiskFlag = {
  title: string;
  detail: string;
  severity: Severity;
};

export type ReplyDraft = {
  reviewId: string;
  reply: string;
};

export type Analysis = {
  headline: string;
  overallScore: number; // 0-100
  grade: string;
  executiveSummary: string;
  praise: Theme[];
  complaints: Theme[];
  risks: RiskFlag[];
  actions: ActionItem[];
  replies: ReplyDraft[];
};

export type Engine = "ai" | "demo";

export type Report = {
  id: string;
  createdAt: string;
  engine: Engine;
  model: string;
  business: BusinessInfo;
  stats: ComputedStats;
  analysis: Analysis;
  reviews: Review[];
};

export type AnalyzeRequest = {
  business: BusinessInfo;
  reviews: Review[];
  mode: Engine;
  llm?: {
    apiKey?: string;
    baseUrl?: string;
    model?: string;
  };
};

export type ReportMeta = {
  id: string;
  businessName: string;
  category?: string;
  score: number;
  grade: string;
  engine: Engine;
  createdAt: string;
  total: number;
  avgRating: number | null;
};
