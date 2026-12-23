// The place icons on the maps: a disc in the layer's color with a symbol for the kind of place. The symbols are the SVG
// files in ./icons, which the legends use too (`.swatch.i-*` in styles/maps.css), so the map and its key always match.
import brewery from './icons/brewery.svg?raw';
import development from './icons/development.svg?raw';
import land from './icons/land.svg?raw';
import landmark from './icons/landmark.svg?raw';
import log from './icons/log.svg?raw';
import register from './icons/register.svg?raw';
import wine from './icons/wine.svg?raw';

const SYMBOLS: Record<string, string> = { brewery, development, land, landmark, log, register, wine };
const SIZE = 28, RATIO = 3; // CSS pixels at icon-size 1, and the pixels drawn for each

type Look = 'solid' | 'hollow' | 'pick';

function draw(svg: string, color: string, look: Look, dark: boolean): ImageData {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = SIZE * RATIO;
  const g = canvas.getContext('2d')!;
  g.scale(RATIO, RATIO);
  const paper = dark ? '#1b201d' : '#ffffff', hollow = look === 'hollow';
  const ring = look === 'pick' ? 3 : 2;
  g.beginPath();
  g.arc(SIZE / 2, SIZE / 2, (SIZE - ring) / 2, 0, Math.PI * 2);
  g.fillStyle = hollow ? paper : color;
  g.fill();
  g.lineWidth = ring;
  g.strokeStyle = look === 'pick' ? (dark ? '#f2c94c' : '#b7860b') : hollow ? color : paper;
  g.stroke();
  const scale = 0.66; // the 24-unit symbol, centered in the disc
  g.translate((SIZE - 24 * scale) / 2, (SIZE - 24 * scale) / 2);
  g.scale(scale, scale);
  g.fillStyle = hollow ? color : paper;
  g.fill(new Path2D(/ d="([^"]+)"/.exec(svg)![1]));
  return g.getImageData(0, 0, canvas.width, canvas.height);
}

/** Adds every icon in each look; run again after a base-map switch, which drops images. */
export function addPlaceIcons(map: any, layers: { id: string; color: string; darkColor: string }[], dark: boolean) {
  for (const l of layers) {
    for (const id of l.id === 'wine' ? ['wine', 'brewery'] : [l.id]) {
      for (const look of ['solid', 'hollow', 'pick'] as const) {
        const name = `mc-${id}-${look}`;
        if (!map.hasImage(name)) map.addImage(name, draw(SYMBOLS[id], dark ? l.darkColor : l.color, look, dark), { pixelRatio: RATIO });
      }
    }
  }
}

/** The icon of a place feature: breweries get a mug; community-level points are hollow; picks have a gold ring. */
export const PLACE_ICON: any = ['concat', 'mc-',
  ['case', ['==', ['get', 'kind'], 'Brewery'], 'brewery', ['get', 'layer']], '-',
  ['case', ['all', ['==', ['get', 'layer'], 'land'], ['!=', ['get', 'pick'], 'none']], 'pick', ['==', ['get', 'precision'], 'community'], 'hollow', 'solid']];
