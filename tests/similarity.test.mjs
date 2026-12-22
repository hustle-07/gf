import test from 'node:test';
import assert from 'node:assert/strict';
import {
  binaryToHex,
  hammingDistanceHex,
  bhattacharyyaSimilarity,
  cosineSimilarity,
  computeWeightedOverall,
  compareSignatures,
  getConfidenceTier,
} from '../js/similarity.js';
import { faceDescriptorSimilarity } from '../js/face-ai.js';

test('binaryToHex converts 64-bit binary string to 16-char hex', () => {
  assert.equal(binaryToHex('1010111100001100'), 'af0c');
  assert.equal(binaryToHex('0'.repeat(64)), '0'.repeat(16));
  assert.equal(binaryToHex('1'.repeat(64)), 'f'.repeat(16));
});

test('hammingDistanceHex calculates exact bit differences', () => {
  assert.equal(hammingDistanceHex('0000000000000000', '0000000000000000'), 0);
  assert.equal(hammingDistanceHex('0000000000000000', 'ffffffffffffffff'), 64);
  assert.equal(hammingDistanceHex('0000', '0003'), 2);
  assert.equal(hammingDistanceHex('abcd', 'abcf'), 1);
});

test('bhattacharyyaSimilarity bounds between 0 and 1', () => {
  const h = [0.25, 0.25, 0.25, 0.25];
  assert.ok(Math.abs(bhattacharyyaSimilarity(h, h) - 1) < 1e-6);
  assert.equal(bhattacharyyaSimilarity([1, 0, 0, 0], [0, 1, 0, 0]), 0);
});

test('cosineSimilarity returns 1 for identical, -1 for opposite, 0 for orthogonal', () => {
  assert.ok(Math.abs(cosineSimilarity([1, 2, 3], [1, 2, 3]) - 1) < 1e-6);
  assert.ok(Math.abs(cosineSimilarity([1, 0], [-1, 0]) + 1) < 1e-6);
  assert.equal(cosineSimilarity([1, 0], [0, 1]), 0);
  assert.equal(cosineSimilarity([0, 0], [1, 1]), 0);
});

test('compareSignatures returns 100% overall for identical signatures', () => {
  const sig = {
    dHash: '0123456789abcdef',
    aHash: 'fedcba9876543210',
    histograms: { rgb: [0.5, 0.5], luma: [0.25, 0.75] },
    structure: [0.6, 0.8],
  };
  const result = compareSignatures(sig, sig);
  assert.equal(result.overall, 100);
  assert.equal(result.hammingDistance, 0);
  assert.equal(result.faceSimilarity, null);
});

test('computeWeightedOverall respects custom weights and neural embedding fusion', () => {
  const metrics = {
    dHashSimilarity: 100,
    aHashSimilarity: 100,
    colorSimilarity: 0,
    lightingSimilarity: 0,
    compositionSimilarity: 0,
  };
  assert.equal(computeWeightedOverall(metrics, { structure: 1, color: 0, lighting: 0, composition: 0 }), 100);
  assert.equal(computeWeightedOverall(metrics, { structure: 0, color: 1, lighting: 0, composition: 0 }), 0);
  assert.equal(
    computeWeightedOverall(metrics, { structure: 0, color: 1, lighting: 0, composition: 0 }, { similarity: 90, distance: 0.12 }),
    Math.round(90 * 0.72)
  );
});

test('getConfidenceTier classifies scores consistently', () => {
  assert.equal(getConfidenceTier(82).key, 'high');
  assert.equal(getConfidenceTier(55).key, 'mid');
  assert.equal(getConfidenceTier(30).key, 'low');
});

test('faceDescriptorSimilarity handles identical and distant 128-D vectors', () => {
  const a = Array(128).fill(0.1);
  const b = Array(128).fill(0.1);
  const same = faceDescriptorSimilarity(a, b);
  assert.equal(same.similarity, 100);
  assert.equal(same.distance, 0);
  assert.equal(faceDescriptorSimilarity([1], [1, 2]), null);
});
