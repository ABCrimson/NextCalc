/**
 * Request schemas of the export routes and the request types inferred from them.
 *
 * Each route validates its JSON body with `validateJson(<schema>)`
 * (`@nextcalc/worker-kit/validate`); the handlers take the same schema's output type plus the
 * verified `userId`, so a schema change reaches the handlers at compile time.
 */

import { z } from 'zod';

/** BCP 47 language tag (`en`, `de`, `zh-Hans`, ...). */
const langSchema = z
  .string()
  .max(35)
  .regex(/^[A-Za-z]{2,3}(?:-[A-Za-z0-9]{2,8})*$/);

export const pdfExportSchema = z.object({
  latex: z.string().min(1).max(10000),
  options: z
    .object({
      pageSize: z.enum(['letter', 'a4', 'legal']).optional(),
      margin: z.number().min(0).max(2).optional(),
      fontSize: z.number().min(8).max(24).optional(),
      title: z.string().max(200).optional(),
      includeMetadata: z.boolean().optional(),
      // BCP 47 document language; also selects the language of the figure /Alt text.
      lang: langSchema.optional(),
    })
    .optional(),
});

export const pngExportSchema = z.object({
  latex: z.string().min(1).max(10000),
  options: z
    .object({
      // Output box in pixels: the image is scaled to fit it (aspect ratio
      // preserved). When neither is given the image renders at `dpi`.
      width: z.number().min(100).max(4000).optional(),
      height: z.number().min(50).max(2000).optional(),
      dpi: z.number().min(72).max(600).optional(),
      backgroundColor: z
        .string()
        .regex(/^#[0-9A-Fa-f]{6}$/)
        .optional(),
      transparent: z.boolean().optional(),
    })
    .optional(),
});

export const svgExportSchema = z.object({
  latex: z.string().min(1).max(10000),
  options: z
    .object({
      fontSize: z.number().min(8).max(72).optional(),
      color: z
        .string()
        .regex(/^#[0-9A-Fa-f]{6}$/)
        .optional(),
      backgroundColor: z.string().optional(),
      inline: z.boolean().optional(),
      // BCP 47 language of the SVG accessible name.
      lang: langSchema.optional(),
    })
    .optional(),
});

/** A validated export request; `userId` is set only when a verified token identified the caller. */
export type PdfExportRequest = z.infer<typeof pdfExportSchema> & { userId?: string };
export type PngExportRequest = z.infer<typeof pngExportSchema> & { userId?: string };
export type SvgExportRequest = z.infer<typeof svgExportSchema> & { userId?: string };
