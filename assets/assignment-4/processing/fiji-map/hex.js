/*
 * Equal-area hexagonal counts for the UAE.
 * Spherical Lambert azimuthal equal-area coordinates in kilometres, centered
 * at 24° N, 54° E. Radius means center-to-vertex distance in the projection.
 */
const UAEHex = (() => {
  const rad = Math.PI / 180;
  const earthRadius = 6371.0088;
  const phi0 = 24 * rad;
  const lambda0 = 54 * rad;
  const sinPhi0 = Math.sin(phi0);
  const cosPhi0 = Math.cos(phi0);
  const sqrt3 = Math.sqrt(3);

  function project(lat, lon) {
    const phi = lat * rad;
    const offset = lon * rad - lambda0;
    const sinPhi = Math.sin(phi);
    const cosPhi = Math.cos(phi);
    const cosOffset = Math.cos(offset);
    const scale = earthRadius * Math.sqrt(2 / (1 + sinPhi0 * sinPhi + cosPhi0 * cosPhi * cosOffset));
    return [
      scale * cosPhi * Math.sin(offset),
      scale * (cosPhi0 * sinPhi - sinPhi0 * cosPhi * cosOffset),
    ];
  }

  function inverse(x, y) {
    const distance = Math.hypot(x, y);
    if (distance === 0) return [24, 54];
    const angle = 2 * Math.asin(distance / (2 * earthRadius));
    const sinAngle = Math.sin(angle);
    const cosAngle = Math.cos(angle);
    const phi = Math.asin(sinPhi0 * cosAngle + y * sinAngle * cosPhi0 / distance);
    const offset = Math.atan2(x * sinAngle, distance * cosPhi0 * cosAngle - y * sinPhi0 * sinAngle);
    return [phi / rad, (lambda0 + offset) / rad];
  }

  function bucket(x, y, radius) {
    const a = (sqrt3 * x - y) / (3 * radius);
    const b = 2 * y / (3 * radius);
    const c = -a - b;
    let q = Math.round(a);
    let r = Math.round(b);
    const s = Math.round(c);
    const qError = Math.abs(q - a);
    const rError = Math.abs(r - b);
    const sError = Math.abs(s - c);
    if (qError > rError && qError > sError) q = -r - s;
    else if (rError > sError) r = -q - s;
    return [q + 0, r + 0];
  }

  function boundary(q, r, radius) {
    const x = sqrt3 * radius * (q + r / 2);
    const y = 1.5 * radius * r;
    const vertices = Array.from({length:6}, (_, i) => {
      const angle = Math.PI / 6 + i * Math.PI / 3;
      return inverse(x + radius * Math.cos(angle), y + radius * Math.sin(angle));
    });
    return {center:inverse(x,y), vertices};
  }

  function aggregate(points, selectedCodes, radius, minimum = 1) {
    if (!Number.isFinite(radius) || radius <= 0) throw new RangeError('Positive hex radius required.');
    const selected = new Set(selectedCodes);
    const bins = new Map();
    let eligibleRecords = 0;
    for (const row of points) {
      const [, lat, lon, code] = row;
      if (!selected.has(code)) continue;
      eligibleRecords += 1;
      const [q, r] = bucket(...project(lat, lon), radius);
      const key = q + ',' + r;
      const bin = bins.get(key) ?? {key,q,r,counts:{},total:0};
      bin.counts[code] = (bin.counts[code] ?? 0) + 1;
      bin.total += 1;
      bins.set(key, bin);
    }
    const cells = [];
    let drawnRecords = 0;
    for (const bin of bins.values()) {
      if (bin.total < minimum) continue;
      const counts = Object.entries(bin.counts).sort(([a,n],[b,m]) => m-n || a.localeCompare(b));
      const winners = counts.filter(([,n]) => n === counts[0][1]).map(([code]) => code);
      cells.push({...bin, counts, winners, ...boundary(bin.q, bin.r, radius)});
      drawnRecords += bin.total;
    }
    cells.sort((a,b) => b.r-a.r || a.q-b.q);
    return {cells, eligibleRecords, drawnRecords, suppressedCells:bins.size - cells.length};
  }

  return {project,inverse,bucket,boundary,aggregate};
})();
if (typeof module !== 'undefined' && module.exports) module.exports = UAEHex;
