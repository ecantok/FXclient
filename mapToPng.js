// Decode a territorial.io map (.bin) into a .png
//
// Usage:
//   node mapToPng.js <mapId> [output.png]
//
// Example (World 1 is map id 11):
//   node mapToPng.js 11 world1.png
//
// Map binaries are downloaded from https://territorial.io/maps/<file>-2.bin
// The format is the same one the game decodes in aVV/aVU (version 2).

import fs from "fs";
import zlib from "zlib";

// map id -> { name, file, land, water } (only maps stored as .bin images)
const MAPS = {
    10: { name: "Europe",         file: 0,  land: [140, 130, 120], water: [12, 12, 76] },
    11: { name: "World 1",        file: 1,  land: [130, 117, 106], water: [12, 12, 68] },
    12: { name: "Caucasia",       file: 2,  land: [130, 117, 106], water: [12, 12, 68] },
    13: { name: "Africa",         file: 3,  land: [120, 105, 92],  water: [12, 12, 60] },
    14: { name: "Middle East",    file: 4,  land: [120, 105, 92],  water: [12, 12, 60] },
    15: { name: "Scandinavia",    file: 5,  land: [140, 130, 120], water: [12, 12, 76] },
    16: { name: "North America",  file: 6,  land: [140, 130, 120], water: [12, 12, 76] },
    17: { name: "South America",  file: 7,  land: [120, 105, 92],  water: [12, 12, 60] },
    18: { name: "Asia",           file: 8,  land: [130, 117, 106], water: [12, 12, 68] },
    19: { name: "Australia",      file: 9,  land: [120, 105, 92],  water: [12, 12, 60] },
    22: { name: "World 2",        file: 10, land: [130, 117, 106], water: [12, 12, 68] },
    23: { name: "British Isles",  file: 11, land: [140, 130, 120], water: [12, 12, 76] },
    24: { name: "Mare Nostrum",   file: 12, land: [157, 136, 117], water: [16, 13, 68] },
    25: { name: "Denmark",        file: 13, land: [140, 130, 120], water: [12, 12, 76] },
    26: { name: "Iberia",         file: 14, land: [120, 105, 92],  water: [12, 12, 60] },
    27: { name: "Japan",          file: 15, land: [130, 117, 106], water: [12, 12, 68] },
    28: { name: "India",          file: 16, land: [120, 105, 92],  water: [12, 12, 60] },
    29: { name: "Black Sea",      file: 17, land: [130, 117, 106], water: [12, 12, 68] },
    30: { name: "Italy",          file: 18, land: [140, 130, 120], water: [12, 12, 76] },
    31: { name: "Iceland",        file: 19, land: [120, 105, 92],  water: [12, 12, 60] },
    32: { name: "Anatolia",       file: 20, land: [120, 105, 92],  water: [12, 12, 60] },
    33: { name: "Falklands",      file: 21, land: [140, 130, 120], water: [12, 12, 76] },
    34: { name: "Antarctica",     file: 22, land: [210, 210, 210], water: [12, 12, 76] },
    35: { name: "Hong Kong",      file: 23, land: [120, 105, 92],  water: [12, 12, 60] },
    36: { name: "Singapore",      file: 24, land: [120, 105, 92],  water: [12, 12, 60] },
};

const VERSION = 2;   // game's map file version
const HEADER = 6;    // version(1) + width(2) + height(2) + layers(1)
const PROB_INIT = 1024;

class RangeDecoder {
    constructor(buf, offset) {
        this.buf = buf;
        this.pos = offset + 1;
        this.range = 0xFFFFFFFF;
        this.code = 0;
        for (let i = 0; i < 4; i++) this.code = this.code * 256 + this.nextByte();
    }

    nextByte() {
        return this.pos < this.buf.length ? this.buf[this.pos++] : 0;
    }

    bit(probs, index) {
        const p = probs[index];
        const bound = (this.range >>> 11) * p;
        let result;
        if (this.code < bound) {
            this.range = bound;
            probs[index] = p + ((2048 - p) >> 5);
            result = 0;
        } else {
            this.code -= bound;
            this.range -= bound;
            probs[index] = p - (p >> 5);
            result = 1;
        }
        while (this.range < 16777216) {
            this.range *= 256;
            this.code = this.code * 256 + this.nextByte();
        }
        return result;
    }

    bits(count) {
        let value = 0;
        for (let i = 0; i < count; i++) {
            this.range = Math.floor(this.range / 2);
            let b = 0;
            if (this.code >= this.range) {
                this.code -= this.range;
                b = 1;
            }
            value = value * 2 + b;
            while (this.range < 16777216) {
                this.range *= 256;
                this.code = this.code * 256 + this.nextByte();
            }
        }
        return value;
    }

    // Exp-Golomb-ish integer used by the game.
    uint(probs, base) {
        let n = 0;
        while (this.bit(probs, base + n)) {
            if (++n > 30) return -1;
        }
        return Math.pow(2, n) + this.bits(n) - 1;
    }
}

class MapState {
    constructor(width, height) {
        this.j = width;
        this.k = height;
        this.edgeOffset = width * (height + 1);
        this.edges = new Uint8Array(this.edgeOffset + (width + 1) * height);
        this.fs = 0;
        this.fu = 0;
        this.fo = 0;
        this.history = 0;
        this.turnProbs = new Uint16Array(27).fill(PROB_INIT);
        this.turnProbs2 = new Uint16Array(27).fill(PROB_INIT);
        this.contourProbs = new Uint16Array(2).fill(PROB_INIT);
        this.uintProbs = new Uint16Array(64).fill(PROB_INIT);
    }

    edgeIndex(fs, fu, dir) {
        const j = this.j;
        const k = this.k;
        switch (dir) {
            case 0: return (fs < j && fu > 0 && fu < k) ? fu * j + fs : -1;
            case 2: return (fs > 0 && fu > 0 && fu < k) ? fu * j + fs - 1 : -1;
            case 1: return (fu < k && fs > 0 && fs < j) ? this.edgeOffset + fu * (j + 1) + fs : -1;
            case 3: return (fu > 0 && fs > 0 && fs < j) ? this.edgeOffset + (fu - 1) * (j + 1) + fs : -1;
        }
        return -1;
    }

    free(dir) {
        const idx = this.edgeIndex(this.fs, this.fu, dir);
        return idx >= 0 && this.edges[idx] !== 2;
    }

    onBorder(fs, fu) {
        return fs === 0 || fu === 0 || fs === this.j || fu === this.k;
    }

    atEnd(fs, fu) {
        return (this.fs === fs && this.fu === fu) || this.onBorder(this.fs, this.fu);
    }

    borderDir(fs, fu) {
        if (fu === 0) return 1;
        if (fu === this.k) return 3;
        return fs === 0 ? 0 : 2;
    }

    start(fs, fu, dir) {
        this.fs = fs;
        this.fu = fu;
        this.history = 0;
        this.step(dir);
    }

    step(dir) {
        this.edges[this.edgeIndex(this.fs, this.fu, dir)] = 2;
        this.fs += [1, 0, -1, 0][dir];
        this.fu += [0, 1, 0, -1][dir];
        this.fo = dir;
    }

    turn(direction) {
        return direction === 0 ? this.fo : ((this.fo + (direction === 1 ? 3 : 1)) & 3);
    }

    remember(direction) {
        this.history = (this.history * 3 + direction) % this.turnProbs.length;
    }
}

function decodeBin(buf) {
    if (buf.length < HEADER + 5 || buf[0] !== VERSION) {
        throw new Error("Not a version " + VERSION + " map file");
    }
    const width = (buf[1] << 8) | buf[2];
    const height = (buf[3] << 8) | buf[4];
    const layers = buf[5];
    if (width < 1 || height < 1 || layers < 1 || layers > 2) {
        throw new Error("Invalid map header");
    }

    const state = new MapState(width, height);
    const dec = new RangeDecoder(buf, HEADER);
    const initial = dec.bits(1);  // value of the top-left cell

    // Open contours.
    let pos = -1;
    while (dec.bit(state.contourProbs, 0)) {
        const skip = dec.uint(state.uintProbs, 0);
        if (skip < 0) throw new Error("Corrupt open contour");
        pos += skip + 1;
        const fs = pos % (width + 1);
        const fu = Math.floor(pos / (width + 1));
        if (fu > height || !state.onBorder(fs, fu)) throw new Error("Contour out of bounds");
        const dir = state.borderDir(fs, fu);
        if (state.edgeIndex(fs, fu, dir) < 0) throw new Error("Invalid contour start");
        walkContour(state, dec, fs, fu, dir, -1, -1);
    }

    // Closed contours.
    pos = -1;
    while (dec.bit(state.contourProbs, 1)) {
        const skip = dec.uint(state.uintProbs, 32);
        if (skip < 0) throw new Error("Corrupt closed contour");
        pos += skip + 1;
        const fs = pos % (width + 1);
        const fu = Math.floor(pos / (width + 1));
        if (fu >= height || fs === 0 || fs >= width || fu === 0) {
            throw new Error("Closed contour out of bounds");
        }
        walkContour(state, dec, fs, fu, 0, fs, fu);
    }

    return { width, height, land: buildMask(state, initial) };
}

function walkContour(state, dec, fs, fu, dir, endX, endY) {
    state.fs = fs;
    state.fu = fu;
    if (!state.free(dir)) throw new Error("Contour starts on a wall");
    state.start(fs, fu, dir);
    while (!state.atEnd(endX, endY)) {
        const direction = nextTurn(state, dec);
        if (direction < 0) throw new Error("Contour walked off the map");
        state.step(state.turn(direction));
    }
}

function nextTurn(state, dec) {
    const straight = state.free(state.fo);
    const left = state.free(state.turn(1));
    const right = state.free(state.turn(2));
    let direction;
    if (straight && !(left || right)) {
        direction = 0;
    } else if (straight && dec.bit(state.turnProbs, state.history)) {
        direction = 0;
    } else if (left && right) {
        direction = dec.bit(state.turnProbs2, state.history) ? 1 : 2;
    } else if (left || right) {
        direction = left ? 1 : 2;
    } else {
        return -1;
    }
    state.remember(direction);
    return direction;
}

function buildMask(state, initial) {
    const j = state.j;
    const k = state.k;
    const edges = state.edges;
    const mask = new Uint8Array(j * k);
    let value = initial;
    for (let fu = 0; fu < k; fu++) {
        const row = fu * j;
        if (fu > 0) value = mask[row - j] ^ (edges[row] >> 1);
        mask[row] = value;
        const edgeRow = state.edgeOffset + fu * (j + 1);
        for (let fs = 1; fs < j; fs++) {
            value ^= edges[edgeRow + fs] >> 1;
            mask[row + fs] = value;
        }
    }
    return mask;
}

const CRC_TABLE = (() => {
    const table = new Int32Array(256);
    for (let n = 0; n < 256; n++) {
        let c = n;
        for (let k = 0; k < 8; k++) c = c & 1 ? 0xEDB88320 ^ (c >>> 1) : c >>> 1;
        table[n] = c;
    }
    return table;
})();

function crc32(buf) {
    let c = 0xFFFFFFFF;
    for (let i = 0; i < buf.length; i++) c = CRC_TABLE[(c ^ buf[i]) & 0xFF] ^ (c >>> 8);
    return (c ^ 0xFFFFFFFF) >>> 0;
}

function chunk(type, data) {
    const typeBuf = Buffer.from(type, "ascii");
    const len = Buffer.alloc(4);
    len.writeUInt32BE(data.length, 0);
    const crc = Buffer.alloc(4);
    crc.writeUInt32BE(crc32(Buffer.concat([typeBuf, data])), 0);
    return Buffer.concat([len, typeBuf, data, crc]);
}

function toPng(width, height, mask, landColor, waterColor) {
    const stride = width * 3 + 1;
    const raw = Buffer.alloc(stride * height);
    for (let y = 0; y < height; y++) {
        let o = y * stride;
        raw[o++] = 0; // no filter
        for (let x = 0; x < width; x++) {
            const color = mask[y * width + x] ? landColor : waterColor;
            raw[o++] = color[0];
            raw[o++] = color[1];
            raw[o++] = color[2];
        }
    }

    const ihdr = Buffer.alloc(13);
    ihdr.writeUInt32BE(width, 0);
    ihdr.writeUInt32BE(height, 4);
    ihdr[8] = 8;  // bit depth
    ihdr[9] = 2;  // RGB
    ihdr[10] = 0;
    ihdr[11] = 0;
    ihdr[12] = 0;

    return Buffer.concat([
        Buffer.from([0x89, 0x50, 0x4E, 0x47, 0x0D, 0x0A, 0x1A, 0x0A]),
        chunk("IHDR", ihdr),
        chunk("IDAT", zlib.deflateSync(raw, { level: 9 })),
        chunk("IEND", Buffer.alloc(0)),
    ]);
}

async function main() {
    const mapId = Number(process.argv[2]);
    const map = MAPS[mapId];
    if (!map) {
        console.error("Usage: node mapToPng.js <mapId> [output.png]");
        console.error("Available map ids: " + Object.keys(MAPS).join(", "));
        process.exit(1);
    }
    const out = process.argv[3] || map.name.toLowerCase().replace(/[^a-z0-9]+/g, "_") + ".png";
    const url = `https://territorial.io/maps/${map.file}-${VERSION}.bin`;

    console.log(`Downloading ${map.name} from ${url} ...`);
    const response = await fetch(url);
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    const buf = Buffer.from(await response.arrayBuffer());

    console.log(`Decoding ${buf.length} bytes ...`);
    const { width, height, land } = decodeBin(buf);
    const png = toPng(width, height, land, map.land, map.water);
    fs.writeFileSync(out, png);
    console.log(`Wrote ${out} (${width}x${height})`);
}

main().catch(err => {
    console.error("Error: " + err.message);
    process.exit(1);
});
