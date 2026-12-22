// Field checks shared by the content schemas (src/content.config.ts, src/lib/site/, src/lib/data/manual.ts), so a date,
// link, source key or tax map ID is checked the same way in every file, with the same message.
import { z } from 'astro/zod';

/** A calendar day, e.g. 2026-12-22. */
export const day = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'a YYYY-MM-DD date');
/** An https link. */
export const https = z.string().regex(/^https:\/\/\S+$/, 'an https URL');
/** A key in src/content/sources.yaml, e.g. vdhDistrict. */
export const sourceKey = z.string().regex(/^[a-z][A-Za-z0-9]*$/, 'a camelCase key');
/** A Madison County tax map ID, e.g. 38-16B. */
export const taxMapId = z.string().regex(/^[0-9]+[A-Z]?(-[0-9A-Z]+)+$/, 'a tax map ID like 38-16B');
/** The id of a place record, e.g. mcva-graves-mill. */
export const placeId = z.string().regex(/^mcva-[a-z0-9]+(-[a-z0-9]+)*$/, 'a place id like mcva-graves-mill');
