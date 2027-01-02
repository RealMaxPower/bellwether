import { z } from "zod";
import { httpsUrlSchema, isoDateSchema, monthStartSchema } from "@/lib/data/primitives";

export const policyKindSchema = z.enum(["monetary", "fiscal", "trade", "regulatory", "exogenous"]);
export type PolicyKind = z.infer<typeof policyKindSchema>;

export const policyKindLabels: Record<PolicyKind, string> = {
  monetary: "Monetary",
  fiscal: "Fiscal",
  trade: "Trade",
  regulatory: "Regulatory",
  exogenous: "Exogenous shock",
};

export const economicSchoolSchema = z.enum([
  "keynesian",
  "monetarist",
  "supply-side",
  "neoclassical",
  "post-keynesian",
  "austrian",
  "structural",
]);
export type EconomicSchool = z.infer<typeof economicSchoolSchema>;

export const economicSchoolLabels: Record<EconomicSchool, string> = {
  keynesian: "Keynesian",
  monetarist: "Monetarist",
  "supply-side": "Supply-side",
  neoclassical: "Neoclassical",
  "post-keynesian": "Post-Keynesian",
  austrian: "Austrian",
  structural: "Structural",
};

export const interpretationSchema = z.object({
  school: economicSchoolSchema,
  economist: z.string(),
  summary: z.string(),
  evidence: z.string().optional(),
});
export type Interpretation = z.infer<typeof interpretationSchema>;

export const sourceSchema = z.object({
  label: z.string(),
  url: httpsUrlSchema,
  kind: z.enum(["primary", "secondary"]).optional(),
});
export type Source = z.infer<typeof sourceSchema>;

export const ismCommentSchema = z.object({
  date: monthStartSchema,
  industry: z.string().optional(),
  quote: z.string(),
  sourceUrl: httpsUrlSchema.optional(),
});
export type ISMComment = z.infer<typeof ismCommentSchema>;

/**
 * /about-the-data tells readers what this schema guarantees about every policy
 * event — at least one primary source, and a verification date. Change the
 * two together.
 */
export const policyFrontmatterSchema = z.object({
  id: z.string().regex(/^[a-z0-9-]+$/, "id must be kebab-case"),
  title: z.string(),
  startDate: monthStartSchema,
  endDate: monthStartSchema.optional(),
  regime: z.string(),
  kind: policyKindSchema,
  isExogenous: z.boolean().default(false),
  summary: z.string(),
  interpretations: z.array(interpretationSchema).min(1),
  sources: z
    .array(sourceSchema)
    .refine((sources) => sources.some((s) => s.kind === "primary"), "needs a primary source"),
  ismComments: z.array(ismCommentSchema).default([]),
  verifiedAt: isoDateSchema,
});
export type PolicyFrontmatter = z.infer<typeof policyFrontmatterSchema>;
