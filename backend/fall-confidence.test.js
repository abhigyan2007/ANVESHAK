import test, { beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { analysePacket, resetAiState } from './ai-engine.js';
import { parseLoraLine } from './lora-parser.js';

beforeEach(resetAiState);

const impact = { id: 1, peakG: 4, minG: 1, tiltDeg: 90, stillRatio: 1 };
const packet = (fallEvent) => ({ device: 'TEST', fallDetected: true, fallEvent });

test('blank LoRa minimum acceleration cannot count as free fall', () => {
  const line = '[ANVESHAK_LORA]ANV,TEST,42,FALL,0,1,850,-1,410,-1,0,0,1,1,0,2,39.5,1,1,1,4,,300,90,1|-71|8.2';
  const incomplete = parseLoraLine(line);
  assert.equal(incomplete.fallEvent.minG, null);
  const result = analysePacket(incomplete);
  assert.deepEqual(result.fall, { detected: true, confidence: null, lastImpactScore: null });
  assert.equal(result.riskScore, 64);

  const complete = parseLoraLine(line.replace('42,FALL', '43,FALL').replace('4,,300', '4,1,300'));
  assert.equal(analysePacket(complete).fall.confidence, 0.85);
});

test('each scored feature must be present even when the impact ID repeats', () => {
  for (const field of ['peakG', 'minG', 'tiltDeg', 'stillRatio']) {
    for (const value of [null, undefined, ' ', false, 'invalid', Infinity]) {
      assert.equal(analysePacket(packet(impact)).fall.confidence, 0.85);
      const { fall } = analysePacket(packet({ ...impact, [field]: value }));
      assert.equal(fall.confidence, null, `${field} = ${value}`);
      assert.equal(fall.lastImpactScore, null, `${field} = ${value}`);
    }
  }
});

test('real zero and numeric strings remain valid, including a score of zero', () => {
  const freeFall = { ...impact, id: '1', minG: '0' };
  assert.equal(analysePacket(packet(freeFall)).fall.confidence, 1);
  const low = { ...impact, id: '1', peakG: 2, tiltDeg: 0, stillRatio: 0 };
  assert.equal(analysePacket(packet(low)).fall.confidence, 0);
});

test('an earlier impact is not confidence for a fall without an event', () => {
  const previous = analysePacket({ ...packet(impact), fallDetected: false });
  assert.equal(previous.fall.confidence, null);
  assert.equal(previous.fall.lastImpactScore, 0.85);
  for (const event of [null, { ...impact, id: 0 }, { ...impact, id: ' ' }, { ...impact, id: -1 }]) {
    const result = analysePacket({ ...packet(event), sosActive: true });
    assert.equal(result.fall.detected, true);
    assert.equal(result.fall.confidence, null);
    assert.equal(result.fall.lastImpactScore, 0.85);
    assert.equal(result.riskScore, 100);
  }
});
