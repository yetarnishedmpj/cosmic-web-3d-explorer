import * as THREE from "three";

const ramps = {
  density: [0x132947, 0x1d7ca7, 0x6be9d5, 0xffc96f, 0xfff5d2].map((value) => new THREE.Color(value)),
  redshift: [0x9ef7ff, 0x66a4ff, 0x5c66ff, 0xff6b87, 0xffd27c].map((value) => new THREE.Color(value)),
  magnitude: [0xfff6d0, 0xffc57a, 0xf17b70, 0x8f79ff, 0x75e4ff].map((value) => new THREE.Color(value)),
};

const scratchColor = new THREE.Color();

self.onmessage = function (event) {
  if (event.data.type === "HYDRATE") {
    const payload = event.data.payload;
    const data = hydrateDataset(payload);
    
    // We can't postMessage a Map with complex values directly if they are instances, 
    // but our Map has string keys and integer values. 
    // However, it's better to just pass it as an array of entries or just reconstruct it on the main thread.
    // Since Map is not cloned by structured clone algorithm in all browsers consistently,
    // we convert Map to an Array of entries.
    const exactNameEntries = Array.from(data.exactNameIndex.entries());

    self.postMessage(
      {
        type: "HYDRATE_DONE",
        data: {
          ...data,
          exactNameIndex: exactNameEntries,
        },
      },
      [
        data.positions.buffer,
        data.redshift.buffer,
        data.magnitude.buffer,
        data.density.buffer,
        data.ra.buffer,
        data.dec.buffer,
        data.distance.buffer,
        data.colorBuffers.density.buffer,
        data.colorBuffers.redshift.buffer,
        data.colorBuffers.magnitude.buffer,
      ]
    );
  }
};

function hydrateDataset(payload) {
  const count = payload.points.length;
  const positions = new Float32Array(count * 3);
  const redshift = new Float32Array(count);
  const magnitude = new Float32Array(count);
  const density = new Float32Array(count);
  const ra = new Float32Array(count);
  const dec = new Float32Array(count);
  const distance = new Float32Array(count);
  const names = new Array(count);
  const normalizedNames = new Array(count);
  const exactNameIndex = new Map();

  for (let index = 0; index < count; index += 1) {
    const point = payload.points[index];
    const offset = index * 3;

    positions[offset] = point[0];
    positions[offset + 1] = point[1];
    positions[offset + 2] = point[2];
    redshift[index] = point[3];
    magnitude[index] = point[4];
    density[index] = point[5];
    ra[index] = point[6] ?? 0;
    dec[index] = point[7] ?? 0;
    distance[index] = point[8] ?? Math.hypot(point[0], point[1], point[2]);

    const name = formatSdssName(ra[index], dec[index]);
    const normalizedName = normalizeSearchTerm(name);
    names[index] = name;
    normalizedNames[index] = normalizedName;

    if (!exactNameIndex.has(normalizedName)) {
      exactNameIndex.set(normalizedName, index);
    }
  }

  const data = {
    meta: payload.meta,
    positions,
    redshift,
    magnitude,
    density,
    ra,
    dec,
    distance,
    names,
    normalizedNames,
    exactNameIndex,
    count,
    colorBuffers: null,
  };

  data.colorBuffers = buildColorBuffers(data);
  return data;
}

function buildColorBuffers(data) {
  const colorBuffers = {
    density: new Float32Array(data.count * 3),
    redshift: new Float32Array(data.count * 3),
    magnitude: new Float32Array(data.count * 3),
  };

  fillColorBuffer(colorBuffers.density, ramps.density, data.density);
  fillColorBuffer(colorBuffers.redshift, ramps.redshift, data.redshift, data.meta.redshiftRange);
  fillColorBuffer(colorBuffers.magnitude, ramps.magnitude, data.magnitude, data.meta.magnitudeRange, true);

  return colorBuffers;
}

function fillColorBuffer(target, ramp, values, range = null, invert = false) {
  for (let index = 0; index < values.length; index += 1) {
    const offset = index * 3;
    let t = range ? normalize(values[index], range[0], range[1]) : values[index];

    if (invert) {
      t = 1 - t;
    }

    sampleColorRamp(ramp, t, scratchColor);
    target[offset] = scratchColor.r;
    target[offset + 1] = scratchColor.g;
    target[offset + 2] = scratchColor.b;
  }
}

function sampleColorRamp(stops, t, target = scratchColor) {
  const clamped = THREE.MathUtils.clamp(t, 0, 1);
  const scaled = clamped * (stops.length - 1);
  const lowerIndex = Math.floor(scaled);
  const upperIndex = Math.min(stops.length - 1, lowerIndex + 1);
  const mix = scaled - lowerIndex;

  return target.copy(stops[lowerIndex]).lerp(stops[upperIndex], mix);
}

function normalize(value, min, max) {
  if (max <= min) {
    return 0.5;
  }

  return (value - min) / (max - min);
}

function normalizeSearchTerm(value) {
  if (!value) {
    return "";
  }

  let normalized = value.toUpperCase().replace(/\s+/g, "").replace(/[^A-Z0-9+\-.]/g, "");

  if (normalized.startsWith("SDSS") && !normalized.startsWith("SDSSJ")) {
    normalized = normalized.replace(/^SDSS/, "SDSSJ");
  } else if (normalized.startsWith("J")) {
    normalized = `SDSS${normalized}`;
  } else if (/^\d/.test(normalized)) {
    normalized = `SDSSJ${normalized}`;
  }

  return normalized;
}

function formatSdssName(raDeg, decDeg) {
  const raHours = raDeg / 15;
  const raHoursPart = Math.floor(raHours);
  const raMinutesFloat = (raHours - raHoursPart) * 60;
  const raMinutesPart = Math.floor(raMinutesFloat);
  const raSeconds = (raMinutesFloat - raMinutesPart) * 60;

  const sign = decDeg >= 0 ? "+" : "-";
  const absDec = Math.abs(decDeg);
  const decDegreesPart = Math.floor(absDec);
  const decMinutesFloat = (absDec - decDegreesPart) * 60;
  const decMinutesPart = Math.floor(decMinutesFloat);
  const decSeconds = (decMinutesFloat - decMinutesPart) * 60;

  return (
    `SDSS J${pad2(raHoursPart)}${pad2(raMinutesPart)}${padFixed(raSeconds, 5, 2)}` +
    `${sign}${pad2(decDegreesPart)}${pad2(decMinutesPart)}${padFixed(decSeconds, 4, 1)}`
  );
}

function pad2(value) {
  return String(value).padStart(2, "0");
}

function padFixed(value, width, fractionDigits) {
  return value.toFixed(fractionDigits).padStart(width, "0");
}
