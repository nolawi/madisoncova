// Build-time data access. Reads validated snapshots from data/published and optional
// run status from .cache/state (present in CI refresh builds, absent in plain clones).
import fs from 'node:fs';
import path from 'node:path';

const ROOT = process.cwd();

export function readPublished<T = any>(name: string): T | null {
  const p = path.join(ROOT, 'data', 'published', `${name}.json`);
  if (!fs.existsSync(p)) return null;
  return JSON.parse(fs.readFileSync(p, 'utf8')) as T;
}

interface SourceStatus {
  last_checked?: string;
  last_success?: string;
  stale?: boolean;
  last_error?: string;
  data_through?: string;
}

export function readStatus(): Record<string, SourceStatus> {
  const p = path.join(process.env.MVW_CACHE || path.join(ROOT, '.cache'), 'state', 'status.json');
  if (!fs.existsSync(p)) return {};
  try { return JSON.parse(fs.readFileSync(p, 'utf8')); } catch { return {}; }
}

export const isIndexable = process.env.PUBLIC_INDEXABLE === '1';
