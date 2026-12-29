import test from 'node:test';
import assert from 'node:assert/strict';
import { campaignPhase, campaignSlug, isCampaignOpen, normalizeCampaignConfig } from '../../shared/campaign.js';

const active = normalizeCampaignConfig({
  slug: 'jornada-2027',
  status: 'active',
  starts_at: '2026-12-20T00:00:00-03:00',
  analysis_at: '2026-12-26T00:00:00-03:00',
  closing_at: '2026-12-30T00:00:00-03:00',
  ends_at: '2027-01-07T23:59:59-03:00'
});

test('campaign phases are reversible and date-driven', () => {
  assert.equal(campaignPhase(active, new Date('2026-12-19T12:00:00-03:00')), 'prelaunch');
  assert.equal(campaignPhase(active, new Date('2026-12-21T12:00:00-03:00')), 'activation');
  assert.equal(campaignPhase(active, new Date('2026-12-27T12:00:00-03:00')), 'analysis');
  assert.equal(campaignPhase(active, new Date('2026-12-30T12:00:00-03:00')), 'closing');
  assert.equal(campaignPhase(active, new Date('2027-01-01T12:00:00-03:00')), 'retention');
  assert.equal(campaignPhase(active, new Date('2027-01-08T12:00:00-03:00')), 'ended');
});

test('campaign can be disabled without changing saved product data', () => {
  const paused = { ...active, status: 'paused' };
  assert.equal(isCampaignOpen(paused, new Date('2026-12-22T12:00:00-03:00')), false);
  assert.equal(campaignSlug(paused, new Date('2026-12-22T12:00:00-03:00')), null);
  assert.equal(campaignPhase({ ...active, status: 'ended' }, new Date('2026-12-22T12:00:00-03:00')), 'ended');
});

test('closing opens at midnight in Sao Paulo and leaves the closing phase on January 1', () => {
  assert.equal(campaignPhase(active, new Date('2026-12-30T02:59:59Z')), 'analysis');
  assert.equal(campaignPhase(active, new Date('2026-12-30T03:00:00Z')), 'closing');
  assert.equal(campaignSlug(active, new Date('2026-12-30T03:00:00Z')), 'jornada-2027');
  assert.equal(campaignPhase(active, new Date('2027-01-01T02:59:59Z')), 'closing');
  assert.equal(campaignPhase(active, new Date('2027-01-01T03:00:00Z')), 'retention');
});
