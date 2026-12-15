// new file. zod pieces shared by the new feature routes (F1–F17).
import { z } from "zod";

export const objectId = z.string().regex(/^[a-f\d]{24}$/i, "Invalid id");

// { [name]: objectId } params schema, e.g. idParams("videoId").
export const idParams = (...names) => z.object(Object.fromEntries(names.map((name) => [name, objectId])));

export const pageQuery = z
  .object({
    page: z.coerce.number().int().min(1).max(10000).optional(),
    limit: z.coerce.number().int().min(1).max(100).optional(),
  })
  .passthrough();
