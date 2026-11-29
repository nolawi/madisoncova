// Tiny wrapper so pages can read pipeline/sources.yaml at build time.
import { parse } from 'yaml';
export default (text: string): any => parse(text);
