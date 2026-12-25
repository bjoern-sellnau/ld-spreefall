// The words over the shops.
//
// One picture, drawn once with the browser's own letters when the second
// renderer starts: two columns of sixteen boards, each eight times as wide as
// it is high, white on black, of which only the red goes to the card. Which
// word a shop gets, and in what colour it is painted, the wall works out for
// itself (src/shaders/rooms.js). They are plain words for what is sold, in the
// language of the street, and nobody's name.

import { SIGN_COLS, SIGN_ROWS } from '../../shaders/rooms.js';

/**
 * Eight words for each of the four sorts of shop the shader knows how to
 * furnish: shelves, tables, clothes and books, and those that do something
 * for you. In the third the first five have dummies in the window and the
 * last three shelves behind it, so the words follow that.
 */
export const SIGN_WORDS = [
  'SPÄTI', 'Lebensmittel', 'OBST & GEMÜSE', 'GETRÄNKE', 'DROGERIE', 'Tabak & Zeitungen', 'FEINKOST', 'KIOSK',
  'Café', 'BÄCKEREI', 'Konditorei', 'EISCAFÉ', 'Weinstube', 'IMBISS', 'Restaurant', 'KNEIPE',
  'MODE', 'Boutique', 'SCHUHE', 'Second Hand', 'SCHNEIDEREI', 'BÜCHER', 'Antiquariat', 'SPIELWAREN',
  'FRISEUR', 'APOTHEKE', 'OPTIK', 'Blumen', 'REISEBÜRO', 'FAHRRÄDER', 'Copyshop', 'UHREN & SCHMUCK',
];

/** Three ways of painting a board. */
const HANDS = [
  '700 46px "Arial Narrow", "Roboto Condensed", "Helvetica Neue", Arial, sans-serif',
  '600 46px Georgia, "Times New Roman", "Noto Serif", serif',
  'italic 700 48px Georgia, "Palatino Linotype", "Noto Serif", serif',
];

/** How big a cell is in texels. */
export const SIGN_CELL = { width: 512, height: 64 };

/**
 * The picture, as one byte a texel.
 * @returns {{data: Uint8Array, width: number, height: number}}
 */
export function drawSigns(doc = document) {
  const width = SIGN_CELL.width * SIGN_COLS, height = SIGN_CELL.height * SIGN_ROWS;
  const canvas = doc.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const g = canvas.getContext('2d', { willReadFrequently: true });
  g.fillStyle = '#000';
  g.fillRect(0, 0, width, height);
  g.fillStyle = '#fff';
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  SIGN_WORDS.forEach((word, i) => {
    const x = (i % SIGN_COLS + 0.5) * SIGN_CELL.width, y = (Math.floor(i / SIGN_COLS) + 0.5) * SIGN_CELL.height;
    // Capitals are printed, small letters are written.
    const loud = word === word.toUpperCase();
    g.font = HANDS[loud ? (i % 5 === 2 ? 1 : 0) : 2];
    // Signwriters give the letters air, and a long word less of it.
    const air = loud ? 7 : 1;
    if ('letterSpacing' in g) g.letterSpacing = `${air}px`;
    const wide = g.measureText(word).width;
    const fit = Math.min(1, (SIGN_CELL.width - 28) / wide);
    g.save();
    g.translate(x + (loud ? air / 2 : 0), y + 3);
    g.scale(fit, 1);
    g.fillText(word, 0, 0);
    g.restore();
  });
  const rgba = g.getImageData(0, 0, width, height).data;
  const data = new Uint8Array(width * height);
  for (let i = 0; i < data.length; i++) data[i] = rgba[i * 4];
  return { data, width, height };
}

/** The picture on the card, with every size of it down to a texel. */
export function signTexture(gl) {
  const s = drawSigns();
  const tex = gl.createTexture();
  gl.bindTexture(gl.TEXTURE_2D, tex);
  gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.R8, s.width, s.height, 0, gl.RED, gl.UNSIGNED_BYTE, s.data);
  gl.pixelStorei(gl.UNPACK_ALIGNMENT, 4);
  gl.generateMipmap(gl.TEXTURE_2D);
  // Not further down than where one board runs into the next.
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAX_LEVEL, 4);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  // Down a street nearly every board is seen from the side.
  const aniso = gl.getExtension('EXT_texture_filter_anisotropic');
  if (aniso) {
    gl.texParameterf(gl.TEXTURE_2D, aniso.TEXTURE_MAX_ANISOTROPY_EXT,
      Math.min(8, gl.getParameter(aniso.MAX_TEXTURE_MAX_ANISOTROPY_EXT)));
  }
  gl.bindTexture(gl.TEXTURE_2D, null);
  return { texture: tex, bytes: Math.round(s.data.length * 4 / 3) };
}
