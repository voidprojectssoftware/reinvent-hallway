// The area the campus map covers: the Strip from below MGM Grand to the
// Sahara monorail station, with a margin, so all six venues and the whole
// monorail are inside it. The same box as scripts/venues/
// cut-tiles.mjs cuts the tiles to, as [[south, west], [north, east]].
export const campus: [[number, number], [number, number]] = [
  [36.075, -115.2],
  [36.15, -115.135],
];
