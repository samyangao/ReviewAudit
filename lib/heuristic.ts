import { computeStats, gradeFromScore } from "./stats";
import type {
  ActionItem,
  Analysis,
  BusinessInfo,
  ComputedStats,
  ReplyDraft,
  Review,
  RiskFlag,
  Severity,
  Theme,
} from "./types";

type Sentiment = "positive" | "neutral" | "negative";

type ThemeDef = {
  key: string;
  complaintTitle: string;
  praiseTitle: string;
  negRe: RegExp;
  posRe: RegExp;
  complaintSummary: string;
  praiseSummary: string;
  impact: string;
  fix: string;
  action: string;
  effort: ActionItem["effort"];
  timeframe: ActionItem["timeframe"];
  amplify: string;
};

const THEMES: ThemeDef[] = [
  {
    key: "waits",
    complaintTitle: "Long wait times",
    praiseTitle: "Short waits & on-time visits",
    negRe: /\b(wait(?:ed|ing|s)?|late|delayed|ran behind|running behind|behind schedule|took (?:forever|so long)|sat there|slow)\b/i,
    posRe: /\b(short wait|right on time|on time|started right away|no wait|prompt|quickly seen|taken back right)\b/i,
    complaintSummary: "Service is not starting when promised, and customers are noticing the pattern.",
    praiseSummary: "Customers value being served promptly and not losing time waiting.",
    impact:
      "Long waits are one of the most common reasons happy customers delay rebooking — and they show up in public reviews as a warning to new customers.",
    fix:
      "Call or text customers as soon as you're running more than 15 minutes behind, and build small buffers into the schedule so one delay does not cascade.",
    action: "Add a delay text + schedule buffers",
    effort: "medium",
    timeframe: "this-week",
    amplify: "Feature 'on-time service' in your Google Business Profile and ask regulars to mention it in reviews.",
  },
  {
    key: "phone",
    complaintTitle: "Phone & follow-up gaps",
    praiseTitle: "Responsive, easy to reach",
    negRe: /\b(phone|call(?:ed|s|ing|back)?|voicemail|answer(?:ed|ing)?|call ?back|never (?:got back|returned)|no one (?:answered|picked up)|unresponsive|ignored|email(?:s|ed|ing)?|text(?:ed|s)? back|respond(?:ed|s|ing)?|response|follow[- ]?up|hung up)\b/i,
    posRe: /\b(answered the phone|answer the phone|called me back|called the next day|follow(?:ed)? up|always respond|text reminders|answered all my|answers quickly|got me in the same)\b/i,
    complaintSummary:
      "Customers say calls, voicemails and emails are not getting a timely response, which turns a small question into a public complaint.",
    praiseSummary: "Customers notice when someone picks up, calls back quickly and follows up after a visit.",
    impact:
      "Every unanswered call is a lost booking. It also exposes you to avoidable 1★ reviews from customers who feel ignored.",
    fix:
      "Set a 2-hour callback rule for calls, voicemails and emails. Route them to a shared inbox or voicemail-to-text so nothing depends on one person.",
    action: "Start a 2-hour callback rule",
    effort: "quick",
    timeframe: "this-week",
    amplify: "Include your direct phone/WhatsApp line in every reply and remind happy customers how easy it was to reach the team.",
  },
  {
    key: "billing",
    complaintTitle: "Billing & cost surprises",
    praiseTitle: "Fair, transparent pricing",
    negRe: /\b(bill(?:ed|ing|s)?|invoice|charge(?:d|s)?|price(?:d|s|y)?|pricing|expensive|overpriced|cost(?:s|ly)?|fee(?:s)?|insurance|quote(?:d|s)?|estimate|hidden|upcharge|refund|payment|charged my card)\b/i,
    posRe: /\b(pricing was (?:transparent|clear|explained)|prices were clear|price was|pricing was|fair pricing|reasonable pricing|transparent|upfront|estimate|quoted)\b/i,
    complaintSummary:
      "Customers feel surprised by what they owe — unexpected charges and unclear pricing are the trigger.",
    praiseSummary: "Customers appreciate clear estimates and pricing that matches what they were told.",
    impact:
      "Billing surprises create the angriest reviews, trigger refund requests, and scare off new customers who compare you on price transparency.",
    fix:
      "Give every customer a clear written estimate before service or checkout, and flag extra charges upfront. Call back anyone who disputed a charge within 24 hours.",
    action: "Give written estimates before every bill",
    effort: "medium",
    timeframe: "this-week",
    amplify: "Mention 'clear upfront estimates' in your profile and ask satisfied customers to call out transparent pricing in reviews.",
  },
  {
    key: "rude",
    complaintTitle: "Rude or dismissive staff",
    praiseTitle: "Friendly, caring staff",
    negRe: /\b(rude|unfriendly|dismissive|attitude|condescending|belittl\w*|unprofessional|snappy|short with|rushed and short|not listened|didn'?t listen|hung up|terrible attitude)\b/i,
    posRe: /\b(friendly|welcoming|kind|polite|attentive|caring|compassionate|gentle|patient|warm|encouraging|thoughtful|lovely)\b/i,
    complaintSummary:
      "The complaint is about how customers were made to feel — being dismissed, rushed or spoken down to by front-line staff.",
    praiseSummary: "The team's warmth and patience is the strongest driver of loyalty and referrals in this review set.",
    impact:
      "How people are treated outweighs technical quality. One dismissive exchange can erase years of goodwill and send prospective customers to competitors.",
    fix:
      "Name the behaviour in your next team huddle, role-play the two most common flashpoints, and have a manager personally follow up on every negative review.",
    action: "Run a team de-escalation reset",
    effort: "medium",
    timeframe: "this-week",
    amplify: "Ask happy customers to name the team members who made them feel welcome — specific praise is far more persuasive than 'nice staff'.",
  },
  {
    key: "rushed",
    complaintTitle: "Rushed or uncomfortable treatment",
    praiseTitle: "Gentle, painless care",
    negRe: /\b(pain(?:ful)?|hurt|rough|rushed|aggressive|poking|stab(?:bed)?|numb(?:ing)? didn'?t)\b/i,
    posRe: /\b(gentle|painless|pain[- ]free|felt no pain|comfortable|careful|thorough|explained everything|explained each step)\b/i,
    complaintSummary: "Some customers felt their appointment was hurried or physically uncomfortable.",
    praiseSummary: "Customers consistently call out gentle, careful treatment and staff who explain each step.",
    impact:
      "Discomfort and feeling rushed are a top reason people avoid returning for follow-up care — and they warn anxious first-time customers away.",
    fix: "Add a 'comfort check' pause mid-appointment, slow down numbing, and explain each step before it happens.",
    action: "Add a comfort check + explain-before-you-act step",
    effort: "quick",
    timeframe: "this-week",
    amplify: "Invite reviews from customers who mention painless treatment — nervous first-timers read those first.",
  },
  {
    key: "scheduling",
    complaintTitle: "Scheduling & booking friction",
    praiseTitle: "Easy booking & reminders",
    negRe: /\b(schedul\w*|reschedul\w*|cancel\w*|on hold|availability|last minute|last-minute|double[- ]booked|get me in)\b/i,
    posRe: /\b(book(?:ed|ing)? online|easy (?:to book|scheduling|booking)|scheduling (?:is|was) (?:easy|simple)|short notice|got me in|fit me in|text reminders?|reminder|reminders)\b/i,
    complaintSummary:
      "Booking, rescheduling or cancellation friction is costing customers time and creating bad will before they even arrive.",
    praiseSummary: "Customers value easy booking, reliable reminders and a schedule that runs as planned.",
    impact:
      "Friction at booking leaks revenue silently: customers who cannot reschedule easily simply stop showing up.",
    fix:
      "Enable online booking and rescheduling, confirm every booking with a text reminder, and explain the cancellation policy clearly at booking.",
    action: "Make booking/rescheduling self-service + send reminders",
    effort: "medium",
    timeframe: "this-month",
    amplify: "Highlight online booking and text reminders on your profile and in review replies.",
  },
  {
    key: "clean",
    complaintTitle: "Cleanliness & condition",
    praiseTitle: "Clean, modern office",
    negRe: /\b(dirty|filthy|unclean|smell(?:s|y)?|outdated|rundown)\b/i,
    posRe: /\b(clean(?:liness|ed)?|tidy|spotless|immaculate|modern|comfortable|welcoming office|nice office)\b/i,
    complaintSummary: "The physical environment fell short for some customers.",
    praiseSummary: "Customers notice and appreciate a spotless, comfortable and well-kept space.",
    impact: "A tired or unclean space makes customers question every other standard behind the scenes.",
    fix: "Run a 15-minute opening and closing checklist, fix the most visible worn item, and post fresh photos of the space.",
    action: "Refresh the space + post new photos",
    effort: "quick",
    timeframe: "this-week",
    amplify: "Post fresh photos to Google Business Profile and invite happy customers to mention the space in reviews.",
  },
  {
    key: "quality",
    complaintTitle: "Work quality & results",
    praiseTitle: "Great results",
    negRe: /\b(poor quality|bad (?:job|work|quality)|broke again|had to (?:come back|return)|redo|botched|not fixed|still (?:hurts|broken|painful))\b/i,
    posRe: /\b(perfect|great work|painless|looks? great|fixed|caught a small issue|thorough|treatment plan)\b/i,
    complaintSummary: "Some customers were unhappy with the result or durability of the work.",
    praiseSummary: "Customers report excellent results — thorough work that holds up and looks great.",
    impact: "Poor outcomes mean rework, refunds and reviews that question your expertise.",
    fix: "Add a post-service quality check and personally reach out to anyone who needed rework to understand why.",
    action: "Add a post-service quality check",
    effort: "medium",
    timeframe: "this-week",
    amplify: "Ask satisfied customers to describe the result they are happy with — specifics build trust.",
  },
  {
    key: "food",
    complaintTitle: "Food quality & portions",
    praiseTitle: "Great food & portions",
    negRe: /\b(bland|tasteless|undercooked|overcooked|burnt|stale|soggy|dry|not fresh|small portions?|tiny portions?|food poisoning|raw (?:chicken|meat|fish))\b/i,
    posRe: /\b(food|dishes?|flavou?r(?:ful)?|delicious|tasty|menu|portions?|serving size|well-cooked|nachos|pasta|porkchop|coffee|cake|meal|brunch|dinner|lunch|breakfast)\b/i,
    complaintSummary: "Some customers were unhappy with the taste, freshness or portion size of their food.",
    praiseSummary: "Customers consistently praise the food — flavour, portion size and consistency keep them coming back.",
    impact: "Food is the core promise of a restaurant or café. A few disappointing plates can outweigh otherwise great service and keep new customers from trying the place.",
    fix: "Review the most-mentioned dishes with the kitchen, tighten portion and seasoning standards, and personally follow up on any food complaint within 24 hours.",
    action: "Run a kitchen quality + portion check",
    effort: "medium",
    timeframe: "this-week",
    amplify: "Post fresh photos of your best-selling dishes and ask happy regulars to name their favourite dish in reviews.",
  },
  {
    key: "atmosphere",
    complaintTitle: "Atmosphere & comfort",
    praiseTitle: "Cozy atmosphere",
    negRe: /\b(noisy|loud|cramped|too hot|too cold|poor lighting|bad ambiance|bad ambience|uncomfortable seating|dated decor)\b/i,
    posRe: /\b(ambiance|ambience|atmosphere|vibe|cozy|cosy|decor|interior|aesthetic)\b/i,
    complaintSummary: "The noise, comfort or overall vibe of the place fell short for some customers.",
    praiseSummary: "Customers love the ambiance — it is a big part of why they choose to stay, linger and come back.",
    impact: "Atmosphere shapes how long guests stay and what they remember. A loud or uncomfortable room can turn a good meal into a one-time visit.",
    fix: "Walk the floor at peak hours, note the noisiest or least comfortable spots, and fix the top two issues (seating, lighting, music or temperature).",
    action: "Fix the top two comfort issues",
    effort: "quick",
    timeframe: "this-week",
    amplify: "Share photos that show the room at its best and invite regulars to mention the vibe in their reviews.",
  },
];

const POS_WORDS =
  /\b(love[ds]?|amazing|great|excellent|fantastic|wonderful|best|friendly|recommend|perfect|happy|helpful|gentle|thorough|awesome|professional|glad|appreciate)\b/i;
const NEG_WORDS =
  /\b(rude|awful|terrible|worst|disappoint\w*|avoid|overpriced|dirty|slow|unprofessional|refund|hidden|unacceptable|frustrat\w*|nightmare|dismissive)\b/i;

const ESCALATION_WORDS =
  /\b(lawyer|attorney|sue|lawsuit|injur\w*|infection|malpractice|negligence|unsafe|scam|fraud|police|health department|refund|chargeback|dispute|report(?:ed|ing)? (?:you|this))\b/i;

const REPLY_BODIES: Record<string, string> = {
  waits:
    "thank you for taking the time to leave this feedback. I'm sorry the wait made you feel your time wasn't respected — that's not the experience we want for anyone. We're reviewing how we run our schedule and will call ahead whenever we're running behind.",
  phone:
    "thank you for flagging this. I'm sorry you had trouble reaching us and didn't get a timely follow-up — that's frustrating, and we can do better. We're tightening our callback process this week.",
  billing:
    "I'm sorry the pricing wasn't clear before you booked — surprise charges are the last thing anyone wants. We're making our prices clearer upfront, and I'd like to walk through the charges with you personally.",
  rude:
    "thank you for telling us this. I'm sorry our team made you feel dismissed — that's not how we want anyone to feel here. I've shared your feedback with the team and we're reviewing what happened.",
  rushed:
    "I'm sorry your visit felt rushed or uncomfortable — you deserve to feel heard and at ease. I'd like to understand what happened and make sure it doesn't happen again.",
  scheduling:
    "thank you for the honest feedback. I'm sorry our scheduling process caused frustration — your time matters to us. We're looking at how we handle changes and reminders.",
  clean:
    "thank you for the feedback. I'm sorry our space didn't meet the standard you expect — we're addressing it right away.",
  quality:
    "I'm sorry the result wasn't what you hoped for. We stand behind our work and I'd like to understand what happened so we can make it right.",
  food:
    "thank you for the honest feedback about the food. I'm sorry it missed the mark — that's not the standard we want to serve. I'd like to understand what you ordered and make it right.",
  atmosphere:
    "thank you for the feedback. I'm sorry the atmosphere didn't feel comfortable — we're looking at the room and fixing it right away.",
  default:
    "thank you for the honest feedback. I'm sorry your experience fell short of what you expected — we'd like to understand what happened and make it right.",
};

function lowerFirst(s: string): string {
  if (!s) return s;
  // Keep acronyms / brand words like "AI" intact.
  if (s.length > 1 && s[1] === s[1].toUpperCase() && /[A-Z]/.test(s[1])) return s;
  return s[0].toLowerCase() + s.slice(1);
}

function joinNatural(items: string[]): string {
  if (items.length <= 1) return items[0] ?? "";
  if (items.length === 2) return `${items[0]} and ${items[1]}`;
  return `${items.slice(0, -1).join(", ")} and ${items[items.length - 1]}`;
}

function clamp(n: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, n));
}

function sentimentOf(r: Review): Sentiment {
  if (r.rating != null) {
    if (r.rating >= 4) return "positive";
    if (r.rating === 3) return "neutral";
    return "negative";
  }
  const pos = POS_WORDS.test(r.text);
  const neg = NEG_WORDS.test(r.text);
  if (neg && !pos) return "negative";
  if (pos && !neg) return "positive";
  return "neutral";
}

function cleanPraiseTitle(business: BusinessInfo): string {
  const category = (business.category ?? "").toLowerCase();
  if (/(restaurant|cafe|café|coffee|bakery|bar|bistro|eatery|food|hotel|resort|salon|spa|gym|shop|store|retail)/.test(category)) {
    return "Clean, comfortable space";
  }
  return "Clean, modern office";
}

function severityFromShare(sharePct: number, count: number): Severity {
  if (sharePct >= 30 || count >= 4) return "high";
  if (sharePct >= 15 || count >= 2) return "medium";
  return "low";
}

/**
 * Offline heuristic analyzer. No network or AI provider needed — used for the
 * "demo analysis" mode and as a deterministic baseline when testing.
 */
export function heuristicAnalysis(
  business: BusinessInfo,
  reviews: Review[],
  statsInput?: ComputedStats,
): Analysis {
  const stats = statsInput ?? computeStats(reviews);
  const negPool: Review[] = [];
  const posPool: Review[] = [];

  for (const r of reviews) {
    const s = sentimentOf(r);
    if (s === "positive") posPool.push(r);
    else negPool.push(r);
  }

  const complaints: Theme[] = [];
  const praise: Theme[] = [];

  for (const def of THEMES) {
    const negHits = negPool.filter((r) => r.text && def.negRe.test(r.text));
    if (negHits.length > 0) {
      const sharePct = negPool.length ? Math.round((negHits.length / negPool.length) * 100) : 0;
      complaints.push({
        title: def.complaintTitle,
        summary: def.complaintSummary,
        mentions: negHits.length,
        sharePct,
        severity: severityFromShare(sharePct, negHits.length),
        impact: def.impact,
        fix: def.fix,
        evidence: negHits.map((r) => ({ reviewId: r.id })),
      });
    }

    const posHits = posPool.filter((r) => r.text && def.posRe.test(r.text));
    if (posHits.length > 0) {
      const sharePct = posPool.length ? Math.round((posHits.length / posPool.length) * 100) : 0;
      praise.push({
        title: def.key === "clean" ? cleanPraiseTitle(business) : def.praiseTitle,
        summary: def.praiseSummary,
        mentions: posHits.length,
        sharePct,
        fix: def.amplify,
        evidence: posHits.map((r) => ({ reviewId: r.id })),
      });
    }
  }

  const severityRank: Record<Severity, number> = { high: 0, medium: 1, low: 2 };
  complaints.sort(
    (a, b) => b.mentions - a.mentions || severityRank[a.severity ?? "low"] - severityRank[b.severity ?? "low"],
  );
  praise.sort((a, b) => b.mentions - a.mentions);
  const topComplaints = complaints.slice(0, 4);
  const topPraise = praise.slice(0, 3);
  const complaintDefs = new Map(THEMES.map((d) => [d.complaintTitle, d]));

  // --- Risk flags ---------------------------------------------------------
  const risks: RiskFlag[] = [];
  const escalating = negPool.filter((r) => r.text && ESCALATION_WORDS.test(r.text));
  if (escalating.length > 0) {
    risks.push({
      title: "Escalation language in negative reviews",
      detail: `${escalating.length} review${escalating.length === 1 ? "" : "s"} mention refunds, safety or legal terms. Read them personally and resolve offline before they spread.`,
      severity: "high",
    });
  }
  if (stats.unrepliedNegative != null && stats.unrepliedNegative >= 2) {
    risks.push({
      title: "Unanswered negative reviews",
      detail: `${stats.unrepliedNegative} of your 1–2★ reviews have no owner response. Reply within 48 hours — silence reads as indifference to future customers.`,
      severity: stats.unrepliedNegative >= 4 ? "high" : "medium",
    });
  }
  if (stats.negativePct >= 30) {
    risks.push({
      title: "High share of 1–2★ reviews",
      detail: `${stats.negativePct}% of rated reviews are 1–2★, which drags down both conversion and local search visibility.`,
      severity: "high",
    });
  }
  if (stats.avgRating != null && stats.avgRating < 4.0) {
    risks.push({
      title: "Average rating below 4.0",
      detail: `At ${stats.avgRating.toFixed(1)}★, you sit below the threshold many customers use as a quick trust filter.`,
      severity: stats.avgRating < 3.5 ? "high" : "medium",
    });
  }
  const sevOrder: Record<Severity, number> = { high: 0, medium: 1, low: 2 };
  const topRisks = risks.sort((a, b) => sevOrder[a.severity] - sevOrder[b.severity]).slice(0, 4);

  // --- Action plan --------------------------------------------------------
  const actions: ActionItem[] = [];
  const seenTitles = new Set<string>();
  const addAction = (a: ActionItem) => {
    if (seenTitles.has(a.title) || actions.length >= 6) return;
    seenTitles.add(a.title);
    actions.push(a);
  };

  if (stats.unrepliedNegative != null && stats.unrepliedNegative > 0) {
    addAction({
      title: `Reply to ${stats.unrepliedNegative} unanswered negative review${stats.unrepliedNegative === 1 ? "" : "s"}`,
      detail:
        "Work through the Reply playbook below within 48 hours. A calm, specific reply can win the customer back and reassures everyone else reading.",
      effort: "quick",
      timeframe: "today",
    });
  }
  for (const theme of topComplaints.slice(0, 3)) {
    const def = complaintDefs.get(theme.title);
    if (!def) continue;
    addAction({ title: def.action, detail: def.fix, effort: def.effort, timeframe: def.timeframe });
  }
  if (stats.responseRate != null && stats.responseRate < 80) {
    addAction({
      title: "Set a 48-hour reply rule for every review",
      detail: `You have replied to ${stats.responseRate}% of the reviews in this batch. Assign one person to answer every new review within two days — even a short thank-you builds trust.`,
      effort: "quick",
      timeframe: "this-week",
    });
  }
  addAction({
    title: "Ask 5 happy customers for a fresh review",
    detail:
      "Send your Google review link to five regulars and invite them to mention the specific thing they value most. Fresh, specific reviews are the cheapest way to lift your average.",
    effort: "quick",
    timeframe: "this-week",
  });
  if (topComplaints.length > 0) {
    addAction({
      title: "Turn the top fix into a weekly habit",
      detail: `Put a 15-minute check-in on the calendar every Monday to review last week's feedback and confirm the "${topComplaints[0].title}" fix is sticking.`,
      effort: "quick",
      timeframe: "this-month",
    });
  }

  // --- Reply drafts -------------------------------------------------------
  const replyCandidates = reviews
    .filter((r) => r.text.trim().length > 0 && (r.rating == null ? sentimentOf(r) !== "positive" : r.rating <= 2))
    .sort((a, b) => {
      const aUnreplied = a.replied === false ? 0 : 1;
      const bUnreplied = b.replied === false ? 0 : 1;
      if (aUnreplied !== bUnreplied) return aUnreplied - bUnreplied;
      const aRating = a.rating ?? 3;
      const bRating = b.rating ?? 3;
      if (aRating !== bRating) return aRating - bRating;
      return b.text.length - a.text.length;
    })
    .slice(0, 3);

  const replies: ReplyDraft[] = replyCandidates.map((r) => {
    const matched = THEMES.find((def) => def.negRe.test(r.text));
    const body = REPLY_BODIES[matched?.key ?? "default"] ?? REPLY_BODIES.default;
    const firstName = (r.author ?? "").trim().split(/\s+/)[0]?.replace(/[^\p{L}\p{N}'-]/gu, "") ?? "";
    const greeting = firstName ? `Hi ${firstName},` : "Hello,";
    const capBody = body.charAt(0).toUpperCase() + body.slice(1);
    const closing = `Please call or reply to us at [your phone or email] so we can make this right.\n\n— ${business.name}`;
    return { reviewId: r.id, reply: `${greeting}\n\n${capBody} ${closing}` };
  });

  // --- Score, headline, summary ------------------------------------------
  const responseComponent = ((stats.responseRate ?? 50) / 100) * 10;
  const penaltyUnreplied = Math.min(12, (stats.unrepliedNegative ?? 0) * 1.5);
  let score = 40;
  if (stats.avgRating != null) score = (stats.avgRating / 5) * 60;
  score += (stats.positivePct / 100) * 15;
  score += responseComponent;
  score -= penaltyUnreplied;
  score -= (stats.negativePct / 100) * 10;
  const overallScore = Math.round(clamp(score, 25, 98));

  let headline: string;
  if (topPraise.length > 0 && topComplaints.length > 0) {
    headline = `${topPraise[0].title} — undermined by ${lowerFirst(topComplaints[0].title)}`;
  } else if (topPraise.length > 0) {
    headline = `${topPraise[0].title} is your reputation engine`;
  } else if (topComplaints.length > 0) {
    headline = "Customers are telling you exactly what to fix";
  } else {
    headline = "Not enough signal in this batch yet";
  }

  const summaryParts: string[] = [];
  if (stats.avgRating != null) {
    summaryParts.push(
      `${business.name} averages ${stats.avgRating.toFixed(1)}★ across ${stats.rated} rated review${stats.rated === 1 ? "" : "s"} in this batch, with ${stats.positivePct}% at 4–5★, ${stats.neutralPct}% at 3★ and ${stats.negativePct}% at 1–2★.`,
    );
  } else {
    summaryParts.push(`${business.name} has ${stats.total} review${stats.total === 1 ? "" : "s"} in this batch, none of which included a star rating.`);
  }
  if (topPraise.length > 0) {
    summaryParts.push(
      `Customers consistently praise ${joinNatural(topPraise.slice(0, 2).map((t) => lowerFirst(t.title)))}.`,
    );
  }
  if (topComplaints.length > 0) {
    summaryParts.push(
      `The biggest leaks are ${joinNatural(
        topComplaints.slice(0, 3).map((t) => `${lowerFirst(t.title)} (${t.mentions} mention${t.mentions === 1 ? "" : "s"})`),
      )}.`,
    );
    summaryParts.push(
      `Fixing ${lowerFirst(topComplaints[0].title)} first is the fastest path to winning back hesitant customers.`,
    );
  } else {
    summaryParts.push("We did not find a consistent complaint theme in this batch — read the 3★ reviews for early warning signs.");
  }

  return {
    headline,
    overallScore,
    grade: gradeFromScore(overallScore),
    executiveSummary: summaryParts.join(" "),
    praise: topPraise,
    complaints: topComplaints,
    risks: topRisks,
    actions,
    replies,
  };
}
