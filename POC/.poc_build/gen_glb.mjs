import fs from "node:fs/promises";

/* 最小合法 GLB：四棱锥（4 顶点 / 4 三角形）+ 一个材质，单位为米 */
const positions = new Float32Array([
  0, 0, 0,  2, 0, 0,  1, 0, 2,  1, 2, 1,
]);
const normals = new Float32Array([
  0, 1, 0,  0, 1, 0,  0, 1, 0,  0, 1, 0,
]);
const indices = new Uint16Array([0, 2, 1, 0, 1, 3, 1, 2, 3, 2, 0, 3]);

const binLength = positions.byteLength + normals.byteLength + indices.byteLength; // 48+48+12=108
const json = {
  asset: { version: "2.0", generator: "poc-test" },
  scene: 0,
  scenes: [{ nodes: [0] }],
  nodes: [{ mesh: 0, name: "测试模型_四棱锥" }],
  meshes: [{ primitives: [{ attributes: { POSITION: 0, NORMAL: 1 }, indices: 2, material: 0 }] }],
  materials: [{
    name: "测试材质",
    pbrMetallicRoughness: { baseColorFactor: [0.83, 0.55, 0.22, 1], metallicFactor: 0, roughnessFactor: 0.7 },
  }],
  accessors: [
    { bufferView: 0, componentType: 5126, count: 4, type: "VEC3", min: [0, 0, 0], max: [2, 2, 2] },
    { bufferView: 0, componentType: 5126, count: 4, type: "VEC3", byteOffset: 48 },
    { bufferView: 1, componentType: 5123, count: 6, type: "SCALAR" },
  ],
  bufferViews: [
    { buffer: 0, byteOffset: 0, byteLength: 96 },
    { buffer: 0, byteOffset: 96, byteLength: 12 },
  ],
  buffers: [{ byteLength: binLength }],
};

const jsonStr = JSON.stringify(json);
const jsonPadded = Buffer.from(jsonStr, "utf8");
const jsonPadLen = (4 - (jsonPadded.length % 4)) % 4;
const jsonChunk = Buffer.concat([jsonPadded, Buffer.alloc(jsonPadLen, 0x20)]);

const bin = Buffer.alloc(binLength);
Buffer.from(positions.buffer, positions.byteOffset, positions.byteLength).copy(bin, 0);
Buffer.from(normals.buffer, normals.byteOffset, normals.byteLength).copy(bin, 48);
Buffer.from(indices.buffer, indices.byteOffset, indices.byteLength).copy(bin, 96);
const binPadLen = (4 - (bin.length % 4)) % 4;

const total = 12 + 8 + jsonChunk.length + 8 + bin.length + binPadLen;
const header = Buffer.alloc(12);
header.writeUInt32LE(0x46546C67, 0);
header.writeUInt32LE(2, 4);
header.writeUInt32LE(total, 8);

const jsonHead = Buffer.alloc(8);
jsonHead.writeUInt32LE(jsonChunk.length, 0);
jsonHead.writeUInt32LE(0x4E4F534A, 4);
const binHead = Buffer.alloc(8);
binHead.writeUInt32LE(bin.length + binPadLen, 0);
binHead.writeUInt32LE(0x004E4942, 4);

const glb = Buffer.concat([header, jsonHead, jsonChunk, binHead, bin, Buffer.alloc(binPadLen)]);
const out = "D:/Work/Project/20260807_外高桥造船酒店内装项目/POC/.poc_build/test_model.glb";
await fs.writeFile(out, glb);
console.log("written", out, glb.length, "bytes; json bytes:", jsonChunk.length, "bin bytes:", bin.length);
