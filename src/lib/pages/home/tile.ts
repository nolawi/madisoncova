// What the homepage loaders in this folder share.
import type { Point } from '../../figures/charts';

/** One "Why Madison County" tile: a headline figure, what it measures, the detail behind it and a link. */
export interface Tile { figure: string; label: string; detail: string; href: string; link: string; spark?: { points: Point[]; label: string } }

/** First year of the "What gets built here" permit figures. */
export const BUILD_FROM = 2018;
