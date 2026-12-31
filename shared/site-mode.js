export function normalizeSiteMode(value) {
  const mode = String(value || '').trim().toLowerCase();
  return ['capture', 'campaign', 'app'].includes(mode) ? mode : 'capture';
}

export function campaignExperienceActive({mode, original = false, preview = false, status, phase}) {
  if (preview) return true;
  return !original && normalizeSiteMode(mode) === 'campaign' && status === 'active' && phase !== 'ended';
}

export function loginDestination({onboarded, campaign = false, preview = false, next = null}) {
  return !onboarded ? 'listen' : campaign || preview ? 'campaign' : next === '/profile' ? 'profile' : 'home';
}

// This value comes from the web server, never from a URL parameter or user storage.
export function siteModeScript(mode) {
  return `<script>window.__TAROT_ORI_SITE_MODE__=${JSON.stringify(normalizeSiteMode(mode))};</script>`;
}
