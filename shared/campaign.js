export const DEFAULT_CAMPAIGN_CONFIG = Object.freeze({
  slug: 'jornada-2027',
  status: 'draft',
  startsAt: '2026-12-20T00:00:00-03:00',
  analysisAt: '2026-12-26T00:00:00-03:00',
  closingAt: '2026-12-30T00:00:00-03:00',
  retentionAt: '2027-01-01T00:00:00-03:00',
  endsAt: '2027-01-07T23:59:59-03:00',
  config: {}
});

const validStatuses = new Set(['draft', 'active', 'paused', 'ended']);

export function normalizeCampaignConfig(row = {}) {
  const config = {
    slug: String(row.slug || DEFAULT_CAMPAIGN_CONFIG.slug),
    status: validStatuses.has(row.status) ? row.status : DEFAULT_CAMPAIGN_CONFIG.status,
    startsAt: row.startsAt || row.starts_at || DEFAULT_CAMPAIGN_CONFIG.startsAt,
    analysisAt: row.analysisAt || row.analysis_at || DEFAULT_CAMPAIGN_CONFIG.analysisAt,
    closingAt: row.closingAt || row.closing_at || DEFAULT_CAMPAIGN_CONFIG.closingAt,
    retentionAt: row.retentionAt || row.retention_at || row.config?.retentionAt || row.config?.retention_at || DEFAULT_CAMPAIGN_CONFIG.retentionAt,
    endsAt: row.endsAt || row.ends_at || DEFAULT_CAMPAIGN_CONFIG.endsAt,
    config: row.config && typeof row.config === 'object' ? row.config : {}
  };
  for (const key of ['startsAt', 'analysisAt', 'closingAt', 'retentionAt', 'endsAt']) {
    if (!Number.isFinite(Date.parse(config[key]))) config[key] = DEFAULT_CAMPAIGN_CONFIG[key];
  }
  return config;
}

export function campaignPhase(campaign = DEFAULT_CAMPAIGN_CONFIG, now = new Date()) {
  const config = normalizeCampaignConfig(campaign);
  if (config.status === 'ended' || now >= new Date(config.endsAt)) return 'ended';
  if (config.status !== 'active') return config.status;
  if (now < new Date(config.startsAt)) return 'prelaunch';
  if (now < new Date(config.analysisAt)) return 'activation';
  if (now < new Date(config.closingAt)) return 'analysis';
  if (now < new Date(config.retentionAt)) return 'closing';
  return 'retention';
}

export function isCampaignOpen(campaign = DEFAULT_CAMPAIGN_CONFIG, now = new Date()) {
  const phase = campaignPhase(campaign, now);
  return ['prelaunch', 'activation', 'analysis', 'closing', 'retention'].includes(phase);
}

export function campaignSlug(campaign = DEFAULT_CAMPAIGN_CONFIG, now = new Date()) {
  return isCampaignOpen(campaign, now) ? normalizeCampaignConfig(campaign).slug : null;
}
