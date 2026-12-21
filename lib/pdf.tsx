import { Document, Page, StyleSheet, Text, View, renderToBuffer } from "@react-pdf/renderer";
import type { Report, Review, Severity, Theme } from "./types";

const C = {
  forest: "#15352B",
  forestSoft: "#2A5446",
  cream: "#F6F1E7",
  card: "#FFFDF8",
  ink: "#1E2724",
  soft: "#55605A",
  muted: "#7C7669",
  line: "#DDD4C5",
  accent: "#C2562B",
  green: "#2F7D5B",
  red: "#B03A2E",
  amber: "#A66A12",
  dangerSoft: "#FBEFEA",
  dangerLine: "#EDC9BC",
  fixBg: "#F0F6F1",
};

const s = StyleSheet.create({
  page: {
    backgroundColor: "#FFFFFF",
    paddingTop: 38,
    paddingHorizontal: 40,
    paddingBottom: 56,
    fontFamily: "Helvetica",
    fontSize: 9.5,
    lineHeight: 1.45,
    color: C.ink,
  },
  brandRow: { flexDirection: "row", justifyContent: "space-between", alignItems: "center", marginBottom: 24 },
  brand: { fontFamily: "Helvetica-Bold", fontSize: 11, letterSpacing: 0.4, color: C.forest },
  brandMeta: { fontSize: 8, color: C.muted },
  kicker: { fontSize: 8, letterSpacing: 2, color: C.accent, fontFamily: "Helvetica-Bold", marginBottom: 8 },
  bizName: { fontFamily: "Times-Bold", fontSize: 30, color: C.forest, lineHeight: 1.08, marginBottom: 4 },
  bizMeta: { fontSize: 9, color: C.muted, marginBottom: 12 },
  headline: { fontFamily: "Times-Italic", fontSize: 15, color: C.ink, marginBottom: 18, lineHeight: 1.3 },
  overviewRow: { flexDirection: "row", marginBottom: 16 },
  overviewLeft: { flex: 1, paddingRight: 18 },
  scoreBox: { width: 148, backgroundColor: C.forest, borderRadius: 10, paddingVertical: 14, paddingHorizontal: 12 },
  scoreNum: { fontFamily: "Times-Bold", fontSize: 42, color: C.cream, lineHeight: 1 },
  scoreSub: { fontSize: 8.5, color: "#D8E4DC", marginTop: 4 },
  scoreLabel: { fontSize: 7, letterSpacing: 1.2, color: "#B9CCC1", marginTop: 8, fontFamily: "Helvetica-Bold" },
  sectionKicker: { fontSize: 7.5, letterSpacing: 1.6, color: C.accent, fontFamily: "Helvetica-Bold", marginBottom: 3 },
  h2: { fontFamily: "Times-Bold", fontSize: 18, color: C.forest, marginBottom: 4 },
  sectionIntro: { fontSize: 9, color: C.soft, marginBottom: 10 },
  label: { fontFamily: "Helvetica-Bold", fontSize: 7, letterSpacing: 1, color: C.muted, marginBottom: 2 },
  paragraph: { fontSize: 9.3, lineHeight: 1.5, color: C.ink, marginBottom: 5 },
  bold: { fontFamily: "Helvetica-Bold", color: C.ink },
  kpiRow: { flexDirection: "row", marginHorizontal: -3, marginBottom: 14 },
  kpiWrap: { width: "20%", paddingHorizontal: 3 },
  kpiCard: { backgroundColor: C.cream, borderRadius: 8, paddingVertical: 8, paddingHorizontal: 8, borderWidth: 0.6, borderColor: C.line },
  kpiValue: { fontFamily: "Helvetica-Bold", fontSize: 14, color: C.forest, marginBottom: 1 },
  kpiLabel: { fontSize: 6.6, color: C.muted, letterSpacing: 0.4 },
  riskCard: { flexDirection: "row", backgroundColor: C.dangerSoft, borderRadius: 8, padding: 9, marginBottom: 6, borderWidth: 0.6, borderColor: C.dangerLine },
  riskBar: { width: 3, borderRadius: 2, marginRight: 8 },
  riskTitle: { fontFamily: "Helvetica-Bold", fontSize: 9.2, color: C.ink, marginBottom: 2 },
  riskDetail: { fontSize: 8.6, color: C.soft, lineHeight: 1.45 },
  section: { marginBottom: 6 },
  themeCard: { borderWidth: 0.7, borderColor: C.line, borderRadius: 8, padding: 10, marginBottom: 9, backgroundColor: C.card },
  praiseCard: { borderWidth: 0.7, borderColor: C.line, borderRadius: 8, padding: 9, marginBottom: 7, backgroundColor: C.cream },
  themeHead: { flexDirection: "row", justifyContent: "space-between", alignItems: "flex-start", marginBottom: 3 },
  themeTitleWrap: { flexDirection: "row", flex: 1, paddingRight: 8 },
  themeRank: { fontFamily: "Helvetica-Bold", fontSize: 8, color: C.accent, width: 18, paddingTop: 2 },
  themeTitle: { fontFamily: "Helvetica-Bold", fontSize: 10.5, color: C.forest, flex: 1 },
  praiseTitle: { fontFamily: "Helvetica-Bold", fontSize: 10.2, color: C.forest, flex: 1, paddingRight: 8 },
  chip: {
    fontSize: 6.6,
    fontFamily: "Helvetica-Bold",
    letterSpacing: 0.6,
    paddingVertical: 2.5,
    paddingHorizontal: 5,
    borderRadius: 4,
    color: "#FFFFFF",
  },
  metaLine: { fontSize: 7.6, color: C.muted, marginBottom: 5, paddingLeft: 18 },
  themeBody: { paddingLeft: 18 },
  fixBox: { backgroundColor: C.fixBg, borderRadius: 6, padding: 7, marginTop: 4, marginBottom: 2 },
  fixLabel: { fontFamily: "Helvetica-Bold", fontSize: 6.6, letterSpacing: 1, color: C.green, marginBottom: 2 },
  fixText: { fontSize: 8.7, lineHeight: 1.45, color: C.ink },
  quoteBox: { borderLeftWidth: 2, borderLeftColor: C.accent, paddingLeft: 8, marginTop: 6 },
  quoteText: { fontFamily: "Times-Italic", fontSize: 8.8, color: C.ink, lineHeight: 1.42 },
  quoteMeta: { fontSize: 7, color: C.muted, marginTop: 2 },
  actionRow: { flexDirection: "row", marginBottom: 8, backgroundColor: C.card, borderWidth: 0.7, borderColor: C.line, borderRadius: 8, padding: 9 },
  actionNum: { fontFamily: "Times-Bold", fontSize: 16, color: C.accent, width: 24 },
  actionBody: { flex: 1 },
  actionTitle: { fontFamily: "Helvetica-Bold", fontSize: 9.8, color: C.forest, marginBottom: 3 },
  tagRow: { flexDirection: "row" },
  tag: {
    fontSize: 6.6,
    fontFamily: "Helvetica-Bold",
    letterSpacing: 0.5,
    color: C.soft,
    backgroundColor: C.cream,
    borderRadius: 4,
    paddingVertical: 2,
    paddingHorizontal: 5,
    marginRight: 4,
  },
  replyCard: { borderWidth: 0.7, borderColor: C.line, borderRadius: 8, padding: 10, marginBottom: 9, backgroundColor: C.card },
  replyBox: { backgroundColor: C.fixBg, borderRadius: 6, padding: 8, marginTop: 7 },
  replyLabel: { fontFamily: "Helvetica-Bold", fontSize: 6.6, letterSpacing: 1, color: C.green, marginBottom: 3 },
  replyText: { fontSize: 8.8, lineHeight: 1.5, color: C.ink },
  noteBox: { backgroundColor: C.cream, borderRadius: 8, padding: 9, marginTop: 10, marginBottom: 6 },
  noteText: { fontSize: 7.4, color: C.muted, lineHeight: 1.5 },
  footer: {
    position: "absolute",
    bottom: 22,
    left: 40,
    right: 40,
    flexDirection: "row",
    justifyContent: "space-between",
    borderTopWidth: 0.6,
    borderTopColor: C.line,
    paddingTop: 6,
  },
  footerText: { fontSize: 7, color: C.muted },
});

/**
 * The built-in PDF fonts use WinAnsi encoding, which has no glyphs for stars,
 * arrows or emoji. Normalise those symbols so AI-generated text never renders
 * as missing glyphs in the PDF.
 */
function pdfSafe(input: string): string {
  return (input ?? "")
    .replace(/★/g, "*")
    .replace(/☆/g, "*")
    .replace(/[⭐🌟✨]/g, "")
    .replace(/→/g, "->")
    .replace(/←/g, "<-")
    .replace(/[✓✔]/g, "+")
    .replace(/\u00A0/g, " ")
    .replace(/[\u{1F000}-\u{1FAFF}\u{2600}-\u{27BF}\u{FE0F}]/gu, "");
}

function truncate(text: string, max: number): string {
  const t = pdfSafe(text).replace(/\r\n/g, "\n").trim();
  return t.length > max ? `${t.slice(0, max - 1).trimEnd()}…` : t;
}

function fmtDate(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric", timeZone: "UTC" });
}

function ratingLabel(rating: number | null): string {
  return rating != null ? `${rating}/5` : "unrated";
}

function reviewMeta(r: Review): string {
  const bits = [ratingLabel(r.rating)];
  if (r.author) bits.push(r.author);
  if (r.date) bits.push(r.date);
  if (typeof r.replied === "boolean") bits.push(r.replied ? "owner replied: yes" : "owner replied: no");
  return bits.join("  ·  ");
}

function severityColor(sev: Severity | undefined): string {
  if (sev === "high") return C.red;
  if (sev === "low") return "#5F7A6C";
  return C.amber;
}

function timeframeLabel(t: string): string {
  if (t === "today") return "TODAY";
  if (t === "this-week") return "THIS WEEK";
  return "THIS MONTH";
}

function effortLabel(e: string): string {
  if (e === "quick") return "QUICK WIN";
  if (e === "medium") return "MEDIUM LIFT";
  return "PROJECT";
}

function Quote({
  review,
  highlight,
  maxText,
}: {
  review: Review;
  highlight?: string;
  maxText: number;
}) {
  return (
    <View style={s.quoteBox}>
      <Text style={s.quoteText}>{`“${truncate(review.text, maxText)}”`}</Text>
      <Text style={s.quoteMeta}>
        {reviewMeta(review)}
        {highlight ? `  ·  signal: ${truncate(highlight, 80)}` : ""}
      </Text>
    </View>
  );
}

function ComplaintCard({
  theme,
  index,
  reviewMap,
}: {
  theme: Theme;
  index: number;
  reviewMap: Map<string, Review>;
}) {
  const quotes = theme.evidence
    .map((e) => ({ ev: e, rev: reviewMap.get(e.reviewId) }))
    .filter((x): x is { ev: { reviewId: string; highlight?: string }; rev: Review } => Boolean(x.rev && x.rev.text.trim()))
    .slice(0, 2);

  return (
    <View style={s.themeCard} wrap={false}>
      <View style={s.themeHead}>
        <View style={s.themeTitleWrap}>
          <Text style={s.themeRank}>{String(index + 1).padStart(2, "0")}</Text>
          <Text style={s.themeTitle}>{truncate(theme.title, 80)}</Text>
        </View>
        <Text style={[s.chip, { backgroundColor: severityColor(theme.severity) }]}>
          {`${(theme.severity ?? "medium").toUpperCase()} PRIORITY`}
        </Text>
      </View>
      <Text style={s.metaLine}>
        {`${theme.mentions} mention${theme.mentions === 1 ? "" : "s"}  ·  ${theme.sharePct}% of at-risk reviews`}
      </Text>
      <View style={s.themeBody}>
        {theme.summary ? <Text style={s.paragraph}>{truncate(theme.summary, 380)}</Text> : null}
        {theme.impact ? (
          <Text style={s.paragraph}>
            <Text style={s.bold}>Why it costs you: </Text>
            {truncate(theme.impact, 360)}
          </Text>
        ) : null}
        {theme.fix ? (
          <View style={s.fixBox}>
            <Text style={s.fixLabel}>THE FIX</Text>
            <Text style={s.fixText}>{truncate(theme.fix, 420)}</Text>
          </View>
        ) : null}
        {quotes.map(({ ev, rev }) => (
          <Quote key={ev.reviewId} review={rev} highlight={ev.highlight} maxText={300} />
        ))}
      </View>
    </View>
  );
}

function PraiseCard({ theme, index, reviewMap }: { theme: Theme; index: number; reviewMap: Map<string, Review> }) {
  const first = theme.evidence.map((e) => ({ ev: e, rev: reviewMap.get(e.reviewId) })).find((x) => x.rev && x.rev.text.trim());
  return (
    <View style={s.praiseCard} wrap={false}>
      <View style={s.themeHead}>
        <Text style={s.praiseTitle}>{`${index + 1}. ${truncate(theme.title, 80)}`}</Text>
        <Text style={[s.chip, { backgroundColor: C.green }]}>
          {`${theme.mentions} MENTION${theme.mentions === 1 ? "" : "S"}  ·  ${theme.sharePct}%`}
        </Text>
      </View>
      {theme.summary ? <Text style={s.paragraph}>{truncate(theme.summary, 320)}</Text> : null}
      {theme.fix ? (
        <Text style={s.paragraph}>
          <Text style={s.bold}>Leverage it: </Text>
          {truncate(theme.fix, 320)}
        </Text>
      ) : null}
      {first && first.rev ? <Quote review={first.rev} maxText={240} /> : null}
    </View>
  );
}

function ReportPdf({ report }: { report: Report }) {
  const { business, stats, analysis, reviews } = report;
  const reviewMap = new Map(reviews.map((r) => [r.id, r]));
  const engineLabel = report.engine === "ai" ? `AI analysis · ${report.model}` : "Offline demo analysis · heuristic";
  const generated = fmtDate(report.createdAt);
  const metaBits = pdfSafe([business.category, business.location].filter(Boolean).join("  ·  "));
  const replyItems = analysis.replies
    .map((reply) => ({ reply, rev: reviewMap.get(reply.reviewId) }))
    .filter((x): x is { reply: { reviewId: string; reply: string }; rev: Review } => Boolean(x.rev));

  return (
    <Document
      title={`Reputation Teardown — ${business.name}`}
      author="ReviewAudit"
      subject="AI reputation teardown report"
      creator="ReviewAudit"
    >
      <Page size="LETTER" style={s.page}>
        {/* Cover */}
        <View style={s.brandRow}>
          <Text style={s.brand}>ReviewAudit</Text>
          <Text style={s.brandMeta}>{truncate(`${engineLabel}  ·  ${generated}`, 90)}</Text>
        </View>
        <Text style={s.kicker}>REPUTATION TEARDOWN</Text>
        <Text style={s.bizName}>{truncate(business.name, 80)}</Text>
        {metaBits ? <Text style={s.bizMeta}>{metaBits}</Text> : null}
        <Text style={s.headline}>{truncate(analysis.headline, 140)}</Text>

        <View style={s.overviewRow}>
          <View style={s.overviewLeft}>
            <Text style={s.label}>EXECUTIVE SUMMARY</Text>
            <Text style={s.paragraph}>{truncate(analysis.executiveSummary, 1200)}</Text>
          </View>
          <View style={s.scoreBox}>
            <Text style={s.scoreNum}>{analysis.overallScore}</Text>
            <Text style={s.scoreSub}>{`out of 100  ·  Grade ${analysis.grade}`}</Text>
            <Text style={s.scoreLabel}>REPUTATION SCORE</Text>
          </View>
        </View>

        <View style={s.kpiRow}>
          <View style={s.kpiWrap}>
            <View style={s.kpiCard}>
              <Text style={s.kpiValue}>{stats.avgRating != null ? `${stats.avgRating.toFixed(1)} / 5` : "n/a"}</Text>
              <Text style={s.kpiLabel}>AVERAGE RATING</Text>
            </View>
          </View>
          <View style={s.kpiWrap}>
            <View style={s.kpiCard}>
              <Text style={s.kpiValue}>{`${stats.total}`}</Text>
              <Text style={s.kpiLabel}>REVIEWS ANALYZED</Text>
            </View>
          </View>
          <View style={s.kpiWrap}>
            <View style={s.kpiCard}>
              <Text style={s.kpiValue}>{stats.rated > 0 ? `${stats.negativePct}%` : "n/a"}</Text>
              <Text style={s.kpiLabel}>1–2 STAR SHARE</Text>
            </View>
          </View>
          <View style={s.kpiWrap}>
            <View style={s.kpiCard}>
              <Text style={s.kpiValue}>{stats.responseRate != null ? `${stats.responseRate}%` : "Not tracked"}</Text>
              <Text style={s.kpiLabel}>OWNER REPLY RATE</Text>
            </View>
          </View>
          <View style={s.kpiWrap}>
            <View style={s.kpiCard}>
              <Text style={s.kpiValue}>{stats.unrepliedNegative != null ? `${stats.unrepliedNegative}` : "n/a"}</Text>
              <Text style={s.kpiLabel}>UNANSWERED 1–2★</Text>
            </View>
          </View>
        </View>

        {analysis.risks.length > 0 ? (
          <View>
            <Text style={s.label}>WATCH-OUTS</Text>
            {analysis.risks.map((risk) => (
              <View key={risk.title} style={s.riskCard} wrap={false}>
                <View style={[s.riskBar, { backgroundColor: severityColor(risk.severity) }]} />
                <View style={{ flex: 1 }}>
                  <Text style={s.riskTitle}>{truncate(risk.title, 110)}</Text>
                  <Text style={s.riskDetail}>{truncate(risk.detail, 380)}</Text>
                </View>
              </View>
            ))}
          </View>
        ) : null}

        <View break />

        {/* 01 — Complaints */}
        <View style={s.section}>
          <Text style={s.sectionKicker}>01 · THE LEAKS</Text>
          <Text style={s.h2}>What is costing you customers</Text>
          <Text style={s.sectionIntro}>
            Ranked by how many reviews mention each issue. Quotes are pulled from the imported reviews.
          </Text>
          {analysis.complaints.length === 0 ? (
            <Text style={s.paragraph}>
              No consistent complaint theme was found in this batch. Read the 3-star reviews for early warning signs.
            </Text>
          ) : (
            analysis.complaints.map((theme, i) => (
              <ComplaintCard key={theme.title} theme={theme} index={i} reviewMap={reviewMap} />
            ))
          )}
        </View>

        {/* 02 — Praise */}
        <View style={s.section}>
          <Text style={s.sectionKicker}>02 · THE ASSETS</Text>
          <Text style={s.h2}>What customers love</Text>
          <Text style={s.sectionIntro}>The strengths to protect — and to put to work in your marketing and review requests.</Text>
          {analysis.praise.length === 0 ? (
            <Text style={s.paragraph}>No clear praise theme was found in this batch.</Text>
          ) : (
            analysis.praise.map((theme, i) => <PraiseCard key={theme.title} theme={theme} index={i} reviewMap={reviewMap} />)
          )}
        </View>

        <View break />

        {/* 03 — Action plan */}
        <View style={s.section}>
          <Text style={s.sectionKicker}>03 · THE PLAN</Text>
          <Text style={s.h2}>Fix this week</Text>
          <Text style={s.sectionIntro}>Prioritised actions. Start at the top — each item is written to be done, not just discussed.</Text>
          {analysis.actions.length === 0 ? (
            <Text style={s.paragraph}>No actions were generated for this batch.</Text>
          ) : (
            analysis.actions.map((action, i) => (
              <View key={action.title} style={s.actionRow} wrap={false}>
                <Text style={s.actionNum}>{String(i + 1).padStart(2, "0")}</Text>
                <View style={s.actionBody}>
                  <Text style={s.actionTitle}>{truncate(action.title, 110)}</Text>
                  <View style={s.tagRow}>
                    <Text style={s.tag}>{timeframeLabel(action.timeframe)}</Text>
                    <Text style={s.tag}>{effortLabel(action.effort)}</Text>
                  </View>
                  <Text style={[s.paragraph, { marginTop: 4, marginBottom: 0 }]}>{truncate(action.detail, 440)}</Text>
                </View>
              </View>
            ))
          )}
        </View>

        {/* 04 — Replies */}
        <View style={s.section}>
          <Text style={s.sectionKicker}>04 · THE PLAYBOOK</Text>
          <Text style={s.h2}>Reply drafts</Text>
          <Text style={s.sectionIntro}>
            Public replies to the most damaging negative reviews. Edit before posting — add your contact details and keep it human.
          </Text>
          {replyItems.length === 0 ? (
            <Text style={s.paragraph}>No reply drafts were generated for this batch.</Text>
          ) : (
            replyItems.map(({ reply, rev }) => (
              <View key={reply.reviewId} style={s.replyCard} wrap={false}>
                <Text style={s.label}>{`CUSTOMER REVIEW  ·  ${reviewMeta(rev).toUpperCase()}`}</Text>
                <Quote review={rev} maxText={380} />
                <View style={s.replyBox}>
                  <Text style={s.replyLabel}>DRAFT REPLY — EDIT BEFORE POSTING</Text>
                  <Text style={s.replyText}>{truncate(reply.reply, 1400)}</Text>
                </View>
              </View>
            ))
          )}
        </View>

        <View style={s.noteBox}>
          <Text style={s.noteText}>
            {`Generated by ReviewAudit on ${generated} using ${engineLabel}. Based on ${stats.total} customer review${stats.total === 1 ? "" : "s"} supplied for this audit; it may not include every review on Google. AI-assisted analysis can make mistakes — verify quotes, figures and claims before sharing this report. This report is not legal, medical or financial advice.`}
          </Text>
        </View>

        <View style={s.footer} fixed>
          <Text style={s.footerText}>{`ReviewAudit  ·  Reputation teardown for ${truncate(business.name, 60)}`}</Text>
          <Text
            style={s.footerText}
            render={({ pageNumber, totalPages }) => `Page ${pageNumber} of ${totalPages}`}
          />
        </View>
      </Page>
    </Document>
  );
}

export async function renderReportPdf(report: Report): Promise<Buffer> {
  return renderToBuffer(<ReportPdf report={report} />);
}
