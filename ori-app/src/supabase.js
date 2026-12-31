import { createBillingCatalogClient } from './billing-catalog-client.js';

const config = window.__TAROT_ORI_CONFIG__ || {};
const supabaseUrl = String(config.supabaseUrl || '').trim();
const supabasePublishableKey = String(config.supabasePublishableKey || '').trim();
export const billingApiUrl = String(config.billingApiUrl || '').replace(/\/$/, '');
const billingCatalogClient = createBillingCatalogClient({ url: billingApiUrl });

export function fetchBillingCatalog(options) {
  return billingCatalogClient.get(options);
}

let client;

export const supabaseConfigured = Boolean(supabaseUrl && supabasePublishableKey);

export async function fetchCampaignConfig(slug = 'jornada-2027') {
  const supabase = await getClient();
  return supabase.from('campaigns').select('slug,status,starts_at,analysis_at,closing_at,ends_at,config,updated_at').eq('slug', slug).maybeSingle();
}

export async function fetchPublishedCardCatalog() {
  let version,data;
  try {
    const response=await fetch('/api/catalog',{credentials:'omit',signal:AbortSignal.timeout(15000)});
    if(!response.ok)throw Error('catalog_unavailable');
    const payload=await response.json();version=payload.version;data=payload.cards;
    if(!version)return {data:[],error:null};
    if(!Array.isArray(data))throw Error('invalid_catalog');
  } catch(error){return {data:null,error};}

  return {
    data: (data || []).map(row => {
      const attributes = row.cultural_attributes || {};
      const group = attributes.group || (row.card_id?.startsWith('major-') ? 'maiores' : row.card_id?.split('-')[0]);
      const groupName = attributes.group_name || (group === 'maiores' ? 'Arcanos Maiores' : null);
      return {
        id: row.card_id,
        number: row.number,
        name: row.editorial_title || row.official_name,
        group,
        groupName,
        cycle: row.cycle,
        keywords: Array.isArray(row.keywords) ? row.keywords.join(' · ') : String(row.keywords || ''),
        text: row.force_text || attributes.meaning || '',
        reversedText: row.reversed_text || '',
        question: attributes.reflection_question || '',
        practice: attributes.practice || '',
        image: row.art_path || `/assets/cards/${row.card_id}.webp`,
        catalogVersion: version.version
      };
    }),
    error: null,
    version
  };
}

export async function getCampaignParticipant(slug = 'jornada-2027') {
  const supabase = await getClient();
  return supabase.from('campaign_participants').select('campaign_slug,status,intention,joined_at,last_seen_at').eq('campaign_slug', slug).maybeSingle();
}

export async function joinCampaign(slug, intention = '') {
  const supabase = await getClient();
  return supabase.rpc('join_campaign', { p_campaign_slug: slug, p_intention: intention || null });
}

export async function tagReadingCampaign(sessionId, slug) {
  const supabase = await getClient();
  return supabase.rpc('touch_campaign_reading', { p_session_id: sessionId, p_campaign_slug: slug });
}

async function getClient() {
  if (!supabaseConfigured) {
    throw new Error('O Tarot Ori ainda não está conectado ao Supabase.');
  }

  if (!client) {
    const { createClient } = await import('https://esm.sh/@supabase/supabase-js@2');
    client = createClient(supabaseUrl, supabasePublishableKey, {
      auth: {
        persistSession: true,
        autoRefreshToken: true,
        detectSessionInUrl: true
      }
    });
  }

  return client;
}

export async function lookupEmailAuthFlow(email) {
  const response = await fetch('/api/auth/flow', {
    method: 'POST',
    headers: {'Content-Type': 'application/json'},
    body: JSON.stringify({email})
  });
  const payload = await response.json().catch(() => null);
  if (!response.ok || !payload?.flow) {
    const error = new Error(payload?.code || 'auth_flow_unavailable');
    error.code = payload?.code || 'auth_flow_unavailable';
    throw error;
  }
  return payload.flow;
}

export async function sendAccessCode(email) {
  const supabase = await getClient();
  const appPath = window.location.pathname === '/trinca' || window.location.pathname.startsWith('/trinca/')
    ? '/trinca/'
    : window.location.pathname === '/login' || window.location.pathname.startsWith('/login/')
      ? '/login'
      : '/';
  return supabase.auth.signInWithOtp({
    email,
    options: {
      shouldCreateUser: false,
      emailRedirectTo: `${window.location.origin}${appPath}`
    }
  });
}

export async function sendSignupConfirmation(email) {
  const supabase = await getClient();
  const appPath = window.location.pathname === '/trinca' || window.location.pathname.startsWith('/trinca/')
    ? '/trinca/'
    : '/login';
  return supabase.auth.signInWithOtp({
    email,
    options: {
      shouldCreateUser: true,
      emailRedirectTo: `${window.location.origin}${appPath}`
    }
  });
}

export async function resendSignupConfirmation(email) {
  const supabase = await getClient();
  const appPath = window.location.pathname === '/trinca' || window.location.pathname.startsWith('/trinca/') ? '/trinca/' : '/login';
  return supabase.auth.resend({type: 'signup', email, options: {emailRedirectTo: `${window.location.origin}${appPath}`}});
}

export async function verifyAccessCode(email, token) {
  const supabase = await getClient();
  return supabase.auth.verifyOtp({ email, token, type: 'email' });
}

export async function getCurrentSession() {
  const supabase = await getClient();
  let result = await supabase.auth.getSession();
  if (result.error || result.data?.session) return result;

  const url = new URL(window.location.href);
  const code = url.searchParams.get('code');
  if (code) {
    result = await supabase.auth.exchangeCodeForSession(code);
    if (result.error) return result;
  } else {
    const params = new URLSearchParams(url.hash.replace(/^#/, ''));
    const access_token = params.get('access_token');
    const refresh_token = params.get('refresh_token');
    if (access_token && refresh_token) {
      result = await supabase.auth.setSession({access_token, refresh_token});
      if (result.error) return result;
    }
  }

  return supabase.auth.getSession();
}

export async function createOriPlusCheckout(planCode, priceId) {
  if (!billingApiUrl) throw new Error('billing_not_configured');
  const { data, error } = await getCurrentSession();
  if (error || !data?.session?.access_token) throw error || new Error('unauthenticated');
  const response = await fetch(`${billingApiUrl}/v1/billing/checkout`, {
    method: 'POST',
    headers: {
      authorization: `Bearer ${data.session.access_token}`,
      'content-type': 'application/json'
    },
    body: JSON.stringify({ planCode, priceId })
  });
  const payload = await response.json().catch(() => null);
  if (!response.ok) {
    const error = new Error(payload?.error || 'billing_failed');
    error.code = payload?.code || 'billing_failed';
    throw error;
  }
  return payload;
}

async function unitBillingRequest(path,body){
 if(!billingApiUrl)throw new Error('billing_not_configured');
 const {data,error}=await getCurrentSession();
 if(error||!data?.session?.access_token)throw error||new Error('unauthenticated');
 const response=await fetch(`${billingApiUrl}/v1/billing/${path}`,{
  method:body?'POST':'GET',cache:'no-store',signal:AbortSignal.timeout(30000),
  headers:{authorization:`Bearer ${data.session.access_token}`,'content-type':'application/json'},
  ...(body?{body:JSON.stringify(body)}:{})});
 const payload=await response.json().catch(()=>null);
 if(!response.ok)throw Object.assign(Error(payload?.error||'billing_failed'),{code:payload?.code||'billing_failed'});
 return payload;
}
export function createUnitCheckout(productCode,priceId,requestKey){return unitBillingRequest('unit-checkout',{productCode,priceId,requestKey});}
export function fetchUnitOrder(orderId){return unitBillingRequest(`unit-orders/${encodeURIComponent(orderId)}`);}
export function fetchSubscriptionOrder(orderId){return unitBillingRequest(`orders/${encodeURIComponent(orderId)}`);}
export function fetchRefundPayments(){return unitBillingRequest('refunds');}
export function requestPaymentRefund(paymentId,reason=''){return unitBillingRequest('refunds',{paymentId,reason});}

export async function cancelOriPlusSubscription() {
  if (!billingApiUrl) throw new Error('billing_not_configured');
  const { data, error } = await getCurrentSession();
  if (error || !data?.session?.access_token) throw error || new Error('unauthenticated');
  const response = await fetch(`${billingApiUrl}/v1/billing/cancel`, {
    method: 'POST',
    headers: { authorization: `Bearer ${data.session.access_token}` }
  });
  const payload = await response.json().catch(() => null);
  if (!response.ok) {
    const error = new Error(payload?.error || 'billing_cancel_failed');
    error.code = payload?.code || 'billing_cancel_failed';
    throw error;
  }
  return payload;
}

export async function signOut() {
  const supabase = await getClient();
  return supabase.auth.signOut();
}

export async function requestAccountDeletion() {
  const supabase = await getClient();
  return supabase.rpc('request_account_deletion');
}

export async function exportAccountData() {
  const supabase = await getClient();
  return supabase.rpc('export_account_data');
}

export async function subscribeToAuthChanges(callback) {
  const supabase = await getClient();
  return supabase.auth.onAuthStateChange(callback);
}

async function getCurrentUser(supabase) {
  const { data, error } = await supabase.auth.getUser();
  if (error) throw error;
  if (!data.user) throw new Error('Sessão não encontrada.');
  return data.user;
}

export async function fetchAccount() {
  const supabase = await getClient();
  const user = await getCurrentUser(supabase);
  const [profileResult, listeningResult, diaryResult, consentResult] = await Promise.all([
    supabase.from('profiles').select('display_name,auto_save_readings,reduced_motion').eq('user_id', user.id).maybeSingle(),
    supabase.from('first_listening').select('status,questionnaire_version,answers,intention,started_at,completed_at').eq('user_id', user.id).maybeSingle(),
    supabase.from('diary_entries').select('id,type,title,body,occurred_at,source_reading_id,source_question_id,campaign_slug,version,created_at,updated_at').eq('user_id', user.id).order('occurred_at', { ascending: false }).order('id', { ascending: false }),
    supabase.from('consents').select('purpose,policy_version,scope,granted_at,revoked_at,updated_at').eq('user_id', user.id).eq('purpose', 'journey_ai').eq('policy_version', 'journey-ai-v1').maybeSingle()
  ]);
  if (profileResult.error) throw profileResult.error;
  if (listeningResult.error) throw listeningResult.error;
  if (diaryResult.error) throw diaryResult.error;
  if (consentResult.error) throw consentResult.error;
  return { user, profile: profileResult.data, firstListening: listeningResult.data, diary: diaryResult.data || [], aiConsent: consentResult.data };
}

export async function fetchBillingStatus() {
  const supabase = await getClient();
  const {data,error}=await supabase.rpc('get_commercial_billing_status');
  if(error)throw error;
  return data;
}

export async function createDiaryEntry({ type, title, body, occurredAt, sourceReadingId = null, sourceQuestionId = null, campaignSlug = null }) {
  const supabase = await getClient();
  const user = await getCurrentUser(supabase);
  return supabase.from('diary_entries').insert({
    user_id: user.id,
    type,
    title,
    body,
    occurred_at: occurredAt,
    source_reading_id: sourceReadingId,
    source_question_id: sourceQuestionId,
    campaign_slug: campaignSlug
  }).select('id,type,title,body,occurred_at,source_reading_id,source_question_id,campaign_slug,version,updated_at').single();
}

export async function updateDiaryEntry(id, { type, title, body, occurredAt, sourceReadingId = null, sourceQuestionId = null, campaignSlug = null, version = 1 }) {
  const supabase = await getClient();
  const user = await getCurrentUser(supabase);
  return supabase.from('diary_entries').update({
    type,
    title,
    body,
    occurred_at: occurredAt,
    source_reading_id: sourceReadingId,
    source_question_id: sourceQuestionId,
    campaign_slug: campaignSlug,
    version: version + 1
  }).eq('id', id).eq('user_id', user.id).eq('version', version).select('id,type,title,body,occurred_at,source_reading_id,source_question_id,campaign_slug,version,updated_at').single();
}

export async function deleteDiaryEntry(id) {
  const supabase = await getClient();
  const user = await getCurrentUser(supabase);
  return supabase.from('diary_entries').delete().eq('id', id).eq('user_id', user.id);
}

export async function saveProfile(displayName) {
  const supabase = await getClient();
  const user = await getCurrentUser(supabase);
  return supabase.from('profiles').upsert({
    user_id: user.id,
    display_name: displayName || null
  }, { onConflict: 'user_id' }).select('display_name,auto_save_readings,reduced_motion').single();
}

export async function syncPersonalState({ favorites = [], daily = {}, checkins = {} } = {}) {
  const supabase = await getClient();
  return supabase.rpc('sync_personal_state', {
    p_favorites: Array.isArray(favorites) ? favorites : [],
    p_daily: daily && typeof daily === 'object' && !Array.isArray(daily) ? daily : {},
    p_checkins: checkins && typeof checkins === 'object' && !Array.isArray(checkins) ? checkins : {}
  });
}

export async function saveFirstListening({ status, answers, intention }) {
  const supabase = await getClient();
  const user = await getCurrentUser(supabase);
  const payload = {
    user_id: user.id,
    status,
    questionnaire_version: 1,
    answers,
    intention: intention || null
  };
  if (status === 'completed') payload.completed_at = new Date().toISOString();
  if (status === 'skipped') payload.completed_at = null;
  return supabase.from('first_listening').upsert(payload, { onConflict: 'user_id' }).select('status,questionnaire_version,answers,intention,started_at,completed_at').single();
}

export async function saveJourneyConsent({ granted, includeDiary = true, includeDreams = false, includeReadings = true }) {
  const supabase = await getClient();
  return supabase.rpc('set_journey_ai_consent', {
    p_granted: Boolean(granted),
    p_include_diary: Boolean(includeDiary),
    p_include_dreams: Boolean(includeDreams),
    p_include_readings: Boolean(includeReadings)
  });
}

export async function admitJourneyQuestion(prompt, sourceIds = [], idempotencyKey, campaignSlug = null) {
  const supabase = await getClient();
  const routeCampaign = new URLSearchParams(window.location.hash.split('?')[1] || '').get('campaign');
  return supabase.rpc('admit_journey_question', {
    p_prompt: prompt,
    p_source_ids: sourceIds,
    p_idempotency_key: idempotencyKey,
    p_campaign_slug: campaignSlug || routeCampaign || null
  });
}

export async function getJourneyQuestion(questionId) {
  const supabase = await getClient();
  const [questionResult, savedResult, sourceResult] = await Promise.all([
    supabase.from('journey_questions').select('id,status,prompt,answer,campaign_slug,created_at,completed_at').eq('id', questionId).maybeSingle(),
    supabase.from('diary_entries').select('id').eq('source_question_id', questionId).eq('type', 'journey_answer').limit(1).maybeSingle(),
    supabase.from('journey_question_sources').select('source_id').eq('question_id', questionId)
  ]);
  if (questionResult.error) return questionResult;
  if (savedResult.error) return { data: questionResult.data, error: savedResult.error };
  if (sourceResult.error) return { data: questionResult.data, error: sourceResult.error };
  return { data: questionResult.data ? { ...questionResult.data, savedEntryId: savedResult.data?.id || null, sourceIds: (sourceResult.data || []).map(source => source.source_id) } : null, error: null };
}

export async function getLatestJourneyQuotaReservation(localDay = null) {
  const supabase = await getClient();
  let query = supabase.from('journey_quota_reservations')
    .select('question_id,status,local_day')
    .order('local_day', { ascending: false })
    .limit(1);
  if (localDay) query = query.eq('local_day', localDay);
  return query.maybeSingle();
}

export async function requestJourneyReport(reportType = 'deep', campaignSlug = null) {
  const supabase = await getClient();
  return supabase.rpc('request_journey_report', { p_report_type: reportType, p_campaign_slug: campaignSlug || null });
}

export async function fetchCommercialBenefits() {
  const supabase = await getClient();
  return supabase.rpc('get_account_commercial_benefits');
}

export async function retryCommercialJourney(reportId) {
  const supabase = await getClient();
  return supabase.rpc('retry_commercial_journey', { p_report_id: reportId });
}

export async function getJourneyReport(reportId) {
  const supabase = await getClient();
  return supabase.from('journey_reports').select('id,status,report_type,window_start,window_end,campaign_slug,output,model_version,prompt_version,input_versions,token_usage,latency_ms,created_at,updated_at').eq('id', reportId).maybeSingle();
}

export async function getLatestJourneyReport(campaignSlug = null) {
  const supabase = await getClient();
  let query = supabase.from('journey_reports').select('id,status,report_type,window_start,window_end,campaign_slug,output,model_version,prompt_version,input_versions,token_usage,latency_ms,created_at,updated_at').order('created_at', { ascending: false }).limit(1);
  query = campaignSlug ? query.eq('campaign_slug', campaignSlug) : query.is('campaign_slug', null);
  return query.maybeSingle();
}

export async function getCampaignJourneyReports(campaignSlug) {
  const supabase = await getClient();
  return supabase.from('journey_reports')
    .select('id,status,report_type,window_start,window_end,campaign_slug,output,model_version,prompt_version,input_versions,token_usage,latency_ms,created_at,updated_at')
    .eq('campaign_slug', campaignSlug)
    .order('created_at', { ascending: false });
}

export async function createCampaignClosingSession(slug, includeIntention = true) {
  const supabase = await getClient();
  return supabase.rpc('create_campaign_closing_session', {
    p_campaign_slug: slug,
    p_include_intention: includeIntention
  });
}

export async function createReadingSession(spreadId, intention = '') {
  const supabase = await getClient();
  return supabase.rpc('create_reading_session', {
    p_spread_id: spreadId,
    p_intention: intention || null
  });
}

export async function getReadingSession(sessionId) {
  const supabase = await getClient();
  return supabase.rpc('get_reading_session', { p_session_id: sessionId });
}

export async function getReadingInterpretationStatus(sessionId) {
  const supabase=await getClient();
  return supabase.from('reading_sessions').select('id,interpretation_status').eq('id',sessionId).maybeSingle();
}

export async function getJourneyReportStatus(reportId) {
  const supabase=await getClient();
  return supabase.from('journey_reports').select('id,status').eq('id',reportId).maybeSingle();
}

export async function fetchSavedReadings(limit = 50) {
  const supabase = await getClient();
  const { data: sessions, error } = await supabase.from('reading_sessions')
    .select('id,spread_id,intention,local_day,is_saved,status,campaign_slug,created_at')
    .eq('is_saved', true)
    .eq('status', 'completed')
    .order('created_at', { ascending: false })
    .limit(limit);
  if (error) return { data: null, error };

  const readings = [];
  for (const session of sessions || []) {
    const result = await getReadingSession(session.id);
    if (result.error) return { data: null, error: result.error };
    const row = Array.isArray(result.data) ? result.data[0] : result.data;
    const positions = (row?.revealed_positions || []).slice().sort((a, b) => Number(a.position) - Number(b.position));
    if (!row || positions.length !== Number(row.total)) continue;
    readings.push({
      id: `remote-${session.id}`,
      date: session.created_at,
      createdAt: session.created_at,
      localDay: session.local_day,
      spread: session.spread_id,
      question: session.intention || '',
      cards: positions.map(position => position.card_id),
      orientations: positions.map(position => position.orientation === 'reversed' ? 'reversed' : 'upright'),
      note: '',
      remoteSessionId: session.id,
      campaignSlug: session.campaign_slug || null,
      interpretationStatus: row.interpretation_status || 'not_requested',
      interpretation: row.interpretation || null
    });
  }
  return { data: readings, error: null };
}

export async function importLegacyReading(reading) {
  const supabase = await getClient();
  return supabase.rpc('import_legacy_reading', {
    p_local_id: reading.id,
    p_spread_id: reading.spread,
    p_intention: reading.question || '',
    p_card_ids: reading.cards || [],
    p_orientations: reading.orientations || (reading.cards || []).map(() => 'upright'),
    p_created_at: reading.date,
    p_campaign_slug: reading.campaignSlug || null
  });
}

export async function revealReadingPosition(sessionId, expectedPosition) {
  const supabase = await getClient();
  return supabase.rpc('reveal_reading_position', {
    p_session_id: sessionId,
    p_expected_position: expectedPosition
  });
}

export async function setReadingSaved(sessionId, saved = true) {
  const supabase = await getClient();
  return supabase.rpc('set_reading_saved', {
    p_session_id: sessionId,
    p_saved: saved
  });
}

export function readableAuthError(error) {
  const message = String(error?.message || '').toLowerCase();
  const code = String(error?.code || '').toLowerCase();
  if (code === 'email_rate_limited' || code === 'over_email_send_rate_limit' || message.includes('only request this after') || message.includes('rate limit')) return 'Muitas tentativas de acesso. Aguarde alguns minutos e tente novamente.';
  if (code === 'rate_limited') return 'Muitas tentativas de acesso nesta rede. Aguarde um minuto e tente novamente.';
  if (code === 'invalid_email' || code === 'email_address_invalid' || message.includes('invalid email') || message.includes('email address is invalid')) return 'Confira o endere\u00e7o de e-mail e tente novamente.';
  if (code === 'auth_flow_unavailable' || code === 'same_origin_required') return 'N\u00e3o foi poss\u00edvel consultar sua conta agora. Tente novamente em instantes.';
  if (code === 'over_email_send_rate_limit' || message.includes('only request this after') || message.includes('rate limit')) return 'Aguarde alguns segundos antes de solicitar outro código para este e-mail.';
  if (message.includes('invalid') || message.includes('expired') || message.includes('otp') || message.includes('token')) return 'Esse código não é válido, expirou ou não corresponde ao último e-mail enviado. Solicite outro e use somente o código da mensagem mais recente.';
  return 'Não foi possível concluir agora. Tente novamente em instantes.';
}

export function readableAuthRequestError(error) {
  const message = String(error?.message || '').toLowerCase();
  const code = String(error?.code || '').toLowerCase();
  if (code === 'email_rate_limited' || code === 'over_email_send_rate_limit' || message.includes('only request this after') || message.includes('rate limit')) return 'Muitas tentativas de acesso. Aguarde alguns minutos e tente novamente.';
  if (code === 'rate_limited') return 'Muitas tentativas de acesso nesta rede. Aguarde um minuto e tente novamente.';
  if (code === 'invalid_email' || code === 'email_address_invalid' || message.includes('invalid email') || message.includes('email address is invalid')) return 'Confira o endere\u00e7o de e-mail e tente novamente.';
  if (code === 'auth_flow_unavailable' || code === 'same_origin_required') return 'N\u00e3o foi poss\u00edvel consultar sua conta agora. Tente novamente em instantes.';
  return 'N\u00e3o foi poss\u00edvel enviar o acesso agora. Tente novamente em instantes.';
}

export function readableJourneyError(error) {
  const message = String(error?.message || '').toLowerCase();
  if (message.includes('entitlement_required')) return 'Esta Jornada faz parte do Ori+.';
  if (message.includes('campaign_participant_required')) return 'Entre na Jornada da campanha antes de continuar.';
  if (message.includes('campaign_not_active') || message.includes('campaign_outside_window')) return 'Esta campanha não está aberta para novas perguntas.';
  if (message.includes('consent_required')) return 'Ative a autorização da Jornada no seu Perfil para continuar.';
  if (message.includes('quota_reserved')) return 'Você já fez uma pergunta da Jornada hoje. Tente novamente amanhã.';
  if (message.includes('source_not_allowed')) return 'Uma das fontes escolhidas não está disponível para esta Jornada.';
  return 'Não foi possível iniciar esta pergunta agora. Tente novamente em instantes.';
}

export function readableReadingError(error) {
  const message = String(error?.message || '').toLowerCase();
  if (message.includes('reading_timeout') || message.includes('failed to fetch') || message.includes('networkerror')) return 'A leitura demorou mais do que o esperado. Confira sua conexão e tente novamente.';
  if (message.includes('function') && message.includes('does not exist')) return 'O banco ainda não está com as funções da tiragem atualizadas. Execute as migrações do Supabase.';
  if (message.includes('catalog_unavailable') || message.includes('catalog_insufficient')) return 'O catálogo ainda não está disponível. Confira a publicação do catálogo no Supabase.';
  if (message.includes('invalid_spread')) return 'Esta tiragem ainda não está disponível.';
  if (message.includes('reading_not_completed')) return 'Revele todas as cartas antes de guardar esta tiragem.';
  if (message.includes('unauthenticated')) return 'Sua sessão expirou. Entre novamente para continuar.';
  if (message.includes('reading_not_found')) return 'Esta leitura não foi encontrada ou não pertence a esta conta.';
  return 'Não foi possível iniciar esta leitura agora. Tente novamente em instantes.';
}
