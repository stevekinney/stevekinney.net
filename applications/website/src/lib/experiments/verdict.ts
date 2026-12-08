/**
 * How an answer reads: `good` needs nothing from the reader, `caution` is worth a look, and
 * `problem` needs a change before the result can be trusted or used.
 */
export type VerdictTone = 'good' | 'caution' | 'problem';

/**
 * The plain answer an experiment gives, in words: one sentence, how much to worry about it, and
 * what to do next. The page shows it with `verdict-panel.svelte`, and a WebMCP tool returns the
 * same words through `describeVerdict`, so a page and an agent never disagree.
 */
export type Verdict = {
  /** One sentence, such as "Gemini Flash is the cheapest model that fits." */
  headline: string;
  /** Leave it out when the answer is neither good nor bad news, such as "Nothing entered yet." */
  tone?: VerdictTone;
  /** One or two sentences that support the headline. */
  detail?: string;
  /** What to do about it, most important first. Each one is a short sentence. */
  steps?: readonly string[];
};

/** How a tone is said in words, so it never rests on color alone. */
export const verdictToneLabels: Record<VerdictTone, string> = {
  good: 'Looks good',
  caution: 'Worth a look',
  problem: 'Needs a fix',
};

/** What the panel shows above the next steps. */
export const VERDICT_STEPS_LABEL = 'What to do next';

/** A verdict as a WebMCP tool returns it: the page's own words, with the tone spelled out. */
export type VerdictReport = {
  headline: string;
  tone: VerdictTone | null;
  toneLabel: string | null;
  detail: string | null;
  steps: string[];
};

/** Turns a verdict into JSON an agent can read, using exactly the words the panel shows. */
export const describeVerdict = (verdict: Verdict): VerdictReport => ({
  headline: verdict.headline.replaceAll('`', ''),
  tone: verdict.tone ?? null,
  toneLabel: verdict.tone ? verdictToneLabels[verdict.tone] : null,
  detail: verdict.detail?.trim() ? verdict.detail.replaceAll('`', '') : null,
  steps: (verdict.steps ?? [])
    .map((step) => step.replaceAll('`', ''))
    .filter((step) => step.trim() !== ''),
});
