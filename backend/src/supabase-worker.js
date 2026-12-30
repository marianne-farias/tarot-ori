import { randomUUID } from 'node:crypto';

function asIn(values) {
  return `(${values.map((value) => String(value).replaceAll(',', '')).join(',')})`;
}

export class SupabaseWorkerRepository {
  constructor({ url = process.env.SUPABASE_URL, serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY, fetchImpl = globalThis.fetch } = {}) {
    this.url = String(url || '').replace(/\/$/, '');
    this.serviceRoleKey = serviceRoleKey;
    this.fetchImpl = fetchImpl;
  }

  async request(path, options = {}) {
    if (!this.url || !this.serviceRoleKey) throw new Error('Supabase worker credentials are not configured.');
    const response = await this.fetchImpl(`${this.url}/rest/v1/${path}`, {
      ...options,
      headers: {
        apikey: this.serviceRoleKey,
        authorization: `Bearer ${this.serviceRoleKey}`,
        'content-type': 'application/json',
        ...(options.headers || {})
      }
    });
    const payload = await response.json().catch(() => null);
    if (!response.ok) {
      const error = new Error(payload?.message || payload?.hint || `Supabase request failed: ${response.status}`);
      error.code = payload?.code || 'supabase_request_failed';
      throw error;
    }
    return payload;
  }

  async rpc(name, body) {
    return this.request(`rpc/${name}`, { method: 'POST', body: JSON.stringify(body) });
  }

  async deleteAuthUser(userId) {
    if (!this.url || !this.serviceRoleKey) throw new Error('Supabase worker credentials are not configured.');
    const response = await this.fetchImpl(`${this.url}/auth/v1/admin/users/${encodeURIComponent(userId)}`, {
      method: 'DELETE',
      headers: {
        apikey: this.serviceRoleKey,
        authorization: `Bearer ${this.serviceRoleKey}`
      }
    });
    if (response.ok || response.status === 404) return true;
    const payload = await response.json().catch(() => null);
    const error = new Error(payload?.msg || payload?.message || `Supabase Auth deletion failed: ${response.status}`);
    error.code = payload?.code || 'auth_delete_failed';
    throw error;
  }

  async claimJourneyQuestionJob(workerId = randomUUID()) {
    const rows = await this.rpc('claim_journey_question_job', { p_worker_id: workerId });
    return Array.isArray(rows) ? rows[0] || null : rows;
  }

  async claimWorkerJobs({interactive=0,background=0,all=0},workerId=randomUUID()) {
    const rows=await this.rpc('claim_worker_jobs',{p_interactive_limit:interactive,p_background_limit:background,p_shared_limit:all,p_worker_id:workerId});
    return Array.isArray(rows)?rows:[];
  }

  async claimJourneyReportJob(workerId = randomUUID()) {
    const rows = await this.rpc('claim_journey_report_job', { p_worker_id: workerId });
    return Array.isArray(rows) ? rows[0] || null : rows;
  }

  async claimReadingInterpretationJob(workerId = randomUUID()) {
    const rows = await this.rpc('claim_reading_interpretation_job', { p_worker_id: workerId });
    return Array.isArray(rows) ? rows[0] || null : rows;
  }

  async loadReadingInterpretationContext(readingId) {
    const readings = await this.request(`reading_sessions?select=id,user_id,catalog_version_id,spread_id,intention,status,is_saved,created_at&id=eq.${readingId}&limit=1`);
    const reading = readings?.[0];
    if (!reading || !reading.is_saved || reading.status !== 'completed') throw new Error('Reading is not eligible for interpretation.');
    const [spreadRows, positions] = await Promise.all([
      this.request(`spreads?select=spread_id,name,purpose&catalog_version_id=eq.${reading.catalog_version_id}&spread_id=eq.${encodeURIComponent(reading.spread_id)}&limit=1`),
      this.request(`reading_positions?select=position_number,card_id,orientation,revealed_at&reading_id=eq.${readingId}&order=position_number.asc`)
    ]);
    const spreadData = spreadRows?.[0];
    if (!spreadData || !positions?.length || positions.some((position) => !position.revealed_at)) throw new Error('Reading positions are incomplete.');
    const consents = await this.request(`consents?select=scope,granted_at,revoked_at&user_id=eq.${reading.user_id}&purpose=eq.journey_ai&policy_version=eq.journey-ai-v1&limit=1`);
    const consent = consents?.[0];
    const canReadReflections = Boolean(consent?.granted_at && !consent?.revoked_at && consent.scope?.include_diary !== false);
    const [positionLabels, cards, reflections, catalogVersions] = await Promise.all([
      this.request(`spread_positions?select=position_number,position_key,label&catalog_version_id=eq.${reading.catalog_version_id}&spread_id=eq.${encodeURIComponent(reading.spread_id)}&order=position_number.asc`),
      this.request(`cards?select=card_id,official_name,editorial_title,keywords,force_text,reversed_text,cultural_attributes&catalog_version_id=eq.${reading.catalog_version_id}&card_id=in.${asIn(positions.map((position) => position.card_id))}`),
      canReadReflections
        ? this.request(`diary_entries?select=title,body,occurred_at&type=in.(reflection,intuition,reading_note)&user_id=eq.${reading.user_id}&occurred_at=lt.${encodeURIComponent(reading.created_at)}&order=occurred_at.desc&limit=20`)
        : Promise.resolve([]),
      this.request(`catalog_versions?select=id,version&id=eq.${reading.catalog_version_id}&limit=1`)
    ]);
    const interpretedCards = positions.map((position) => {
      const card = cards.find((candidate) => candidate.card_id === position.card_id);
      const spreadPosition = positionLabels.find((item) => item.position_number === position.position_number);
      const meaning = position.orientation === 'reversed' ? card?.reversed_text : card?.force_text;
      if (!card || !meaning || !spreadPosition?.position_key) throw new Error('Card or spread position editorial meaning is missing.');
      const editorial = card.cultural_attributes || {};
      return {
        cardId: position.card_id,
        positionId: spreadPosition.position_key,
        position: position.position_number,
        positionKey: spreadPosition.position_key,
        positionName: spreadPosition.label,
        name: card.official_name,
        editorialTitle: card.editorial_title || card.official_name,
        group: editorial.group_name || null,
        theme: editorial.theme || null,
        orientation: position.orientation,
        meaningLabel: position.orientation === 'reversed'
          ? editorial.group ? 'Quando há desequilíbrio' : 'Significado editorial para a posição invertida'
          : 'Significado editorial principal',
        keywords: card.keywords,
        meaning,
        reflectionQuestion: editorial.reflection_question || null
      };
    });
    const reflectionsAuthorized = Boolean(consent?.granted_at && !consent?.revoked_at && consent.scope?.include_diary !== false);
    return {
      reading: {
        id: reading.id,
        intention: reading.intention,
        catalogVersionId: reading.catalog_version_id,
        catalogVersion: catalogVersions?.[0]?.version || null
      },
      spread: { id: spreadData.spread_id, name: spreadData.name, purpose: spreadData.purpose, positions: positionLabels.map((position) => position.label) },
      cards: interpretedCards,
      reflections: reflections || [],
      reflectionsAuthorized
    };
  }

  async finishReadingInterpretationJob({ jobId, executionToken, status, interpretation = null, errorCode = null, promptVersion = null }) {
    return this.rpc('finish_reading_interpretation_job', {
      p_job_id: jobId,
      p_execution_token: executionToken,
      p_status: status,
      p_interpretation: interpretation,
      p_error_code: errorCode,
      p_prompt_version: promptVersion
    });
  }

  async claimAccountDeleteJob(workerId = randomUUID()) {
    const rows = await this.rpc('claim_account_delete_job', { p_worker_id: workerId });
    return Array.isArray(rows) ? rows[0] || null : rows;
  }

  async loadQuestionContext(questionId) {
    const questions = await this.request(`journey_questions?select=id,user_id,status,prompt,consent_version,local_day&id=eq.${questionId}`);
    const question = questions?.[0];
    if (!question) throw new Error('Journey question not found.');

    const refs = await this.request(`journey_question_sources?select=source_type,source_id,source_version&question_id=eq.${questionId}`);
    const diaryRefs = refs.filter((ref) => ref.source_type !== 'reading' && ref.source_type !== 'first_listening');
    const readingRefs = refs.filter((ref) => ref.source_type === 'reading');
    const firstListeningRefs = refs.filter((ref) => ref.source_type === 'first_listening');
    const sources = [];

    if (diaryRefs.length) {
      const ids = diaryRefs.map((ref) => ref.source_id);
      const diaryRows = await this.request(`diary_entries?select=id,type,title,body,occurred_at,version&id=in.${asIn(ids)}`);
      for (const row of diaryRows || []) {
        sources.push({
          sourceId: row.id,
          sourceType: row.type,
          sourceVersion: row.version,
          occurredAt: row.occurred_at,
          title: row.title,
          body: row.body
        });
      }
    }

    if (readingRefs.length) {
      const readingIds = readingRefs.map((ref) => ref.source_id);
      const readings = await this.request(`reading_sessions?select=id,catalog_version_id,spread_id,intention,version,completed_at&id=in.${asIn(readingIds)}`);
      const positions = await this.request(`reading_positions?select=reading_id,position_number,card_id,orientation,reflection&reading_id=in.${asIn(readingIds)}`);
      const catalogIds = [...new Set((readings || []).map((reading) => reading.catalog_version_id))];
      const cardIds = [...new Set((positions || []).map((position) => position.card_id))];
      const [cards, catalogVersions] = catalogIds.length
        ? await Promise.all([
          cardIds.length
            ? this.request(`cards?select=catalog_version_id,card_id,official_name,editorial_title,keywords,force_text,reversed_text,cultural_attributes&catalog_version_id=in.${asIn(catalogIds)}&card_id=in.${asIn(cardIds)}`)
            : Promise.resolve([]),
          this.request(`catalog_versions?select=id,version&id=in.${asIn(catalogIds)}`)
        ])
        : [[], []];

      for (const reading of readings || []) {
        const readingPositions = (positions || [])
          .filter((position) => position.reading_id === reading.id)
          .sort((a, b) => a.position_number - b.position_number)
          .map((position) => {
            const card = (cards || []).find((item) => item.catalog_version_id === reading.catalog_version_id && item.card_id === position.card_id);
            const editorial = card?.cultural_attributes || {};
            return {
              position: position.position_number,
              cardId: position.card_id,
              orientation: position.orientation,
              meaningLabel: position.orientation === 'reversed'
                ? editorial.group ? 'Quando há desequilíbrio' : 'Significado editorial para a posição invertida'
                : 'Significado editorial principal',
              reflection: position.reflection || null,
              name: card?.official_name || position.card_id,
              editorialTitle: card?.editorial_title || null,
              keywords: card?.keywords || [],
              theme: editorial.theme || null,
              reflectionQuestion: editorial.reflection_question || null,
              text: position.orientation === 'reversed' ? card?.reversed_text : card?.force_text
            };
          });
        const ref = readingRefs.find((item) => item.source_id === reading.id);
        const catalogVersion = (catalogVersions || []).find((item) => item.id === reading.catalog_version_id)?.version || reading.catalog_version_id;
        sources.push({
          sourceId: reading.id,
          sourceType: 'reading',
          sourceVersion: ref?.source_version || reading.version,
          occurredAt: reading.completed_at,
          title: reading.spread_id,
          body: reading.intention || '',
          reading: { spreadId: reading.spread_id, catalogVersion, cards: readingPositions }
        });
      }
    }

    if (firstListeningRefs.length) {
      const firstListeningRows = await this.request(`first_listening?select=user_id,status,questionnaire_version,answers,intention,completed_at,updated_at&user_id=eq.${question.user_id}&status=eq.completed&limit=1`);
      const firstListening = firstListeningRows?.[0];
      if (firstListening) {
        const ref = firstListeningRefs[0];
        sources.push({
          sourceId: firstListening.user_id,
          sourceType: 'first_listening',
          sourceVersion: ref?.source_version || firstListening.questionnaire_version,
          occurredAt: firstListening.completed_at || firstListening.updated_at,
          title: 'Primeira Escuta',
          body: JSON.stringify({ answers: firstListening.answers || {}, intention: firstListening.intention || null })
        });
      }
    }

    const consents = await this.request(`consents?select=scope,granted_at,revoked_at&user_id=eq.${question.user_id}&purpose=eq.journey_ai&policy_version=eq.journey-ai-v1&limit=1`);
    const consent = consents?.[0];
    return {
      question: { id: question.id, status: question.status, prompt: question.prompt, sourceIds: refs.map((ref) => ref.source_id) },
      sources,
      consent: {
        granted: Boolean(consent?.granted_at && !consent?.revoked_at),
        includeDiary: consent?.scope?.include_diary !== false,
        includeDreams: consent?.scope?.include_dreams === true,
        includeReadings: consent?.scope?.include_readings !== false,
        includeFirstListening: Boolean(consent?.granted_at && !consent?.revoked_at)
      }
    };
  }

  async finishJourneyQuestionJob({ jobId, executionToken, status, answer = null, errorCode = null }) {
    return this.rpc('finish_journey_question_job', {
      p_job_id: jobId,
      p_execution_token: executionToken,
      p_status: status,
      p_answer: answer,
      p_error_code: errorCode
    });
  }

  async loadReportContext(reportId) {
    const reports = await this.request(`journey_reports?select=id,user_id,status,report_type,window_start,window_end,scope_version,source_revision,campaign_slug&id=eq.${reportId}`);
    const report = reports?.[0];
    if (!report) throw new Error('Journey report not found.');
    const refs = await this.request(`journey_report_sources?select=source_type,source_id,source_version&report_id=eq.${reportId}`);
    const diaryRefs = refs.filter((ref) => ref.source_type !== 'reading' && ref.source_type !== 'first_listening');
    const readingRefs = refs.filter((ref) => ref.source_type === 'reading');
    const firstListeningRefs = refs.filter((ref) => ref.source_type === 'first_listening');
    const sources = [];
    if (diaryRefs.length) {
      const ids = diaryRefs.map((ref) => ref.source_id);
      const rows = await this.request(`diary_entries?select=id,user_id,type,title,body,occurred_at,version&user_id=eq.${report.user_id}&id=in.${asIn(ids)}`);
      for (const row of rows || []) {
        const ref = diaryRefs.find((item) => item.source_id === row.id);
        sources.push({ sourceId: row.id, sourceType: row.type, sourceVersion: ref?.source_version || row.version, occurredAt: row.occurred_at, title: row.title, body: row.body });
      }
    }
    if (readingRefs.length) {
      const ids = readingRefs.map((ref) => ref.source_id);
      const readings = await this.request(`reading_sessions?select=id,user_id,catalog_version_id,spread_id,intention,version,completed_at,created_at&user_id=eq.${report.user_id}&status=eq.completed&is_saved=eq.true&id=in.${asIn(ids)}`);
      const scopedReadingIds = (readings || []).map((reading) => reading.id);
      const positions = scopedReadingIds.length
        ? await this.request(`reading_positions?select=reading_id,position_number,card_id,orientation,reflection&reading_id=in.${asIn(scopedReadingIds)}`)
        : [];
      const catalogIds = [...new Set((readings || []).map((reading) => reading.catalog_version_id))];
      const cardIds = [...new Set((positions || []).map((position) => position.card_id))];
      const spreadKeys = [...new Map((readings || []).map((reading) => [`${reading.catalog_version_id}:${reading.spread_id}`, reading])).values()];
      const [cards, catalogVersions, positionLabelsBySpread] = catalogIds.length
        ? await Promise.all([
          cardIds.length
            ? this.request(`cards?select=catalog_version_id,card_id,official_name,editorial_title,keywords,force_text,reversed_text,cultural_attributes&catalog_version_id=in.${asIn(catalogIds)}&card_id=in.${asIn(cardIds)}`)
            : Promise.resolve([]),
          this.request(`catalog_versions?select=id,version&id=in.${asIn(catalogIds)}`),
          Promise.all(spreadKeys.map((reading) => this.request(`spread_positions?select=catalog_version_id,spread_id,position_number,position_key,label&catalog_version_id=eq.${reading.catalog_version_id}&spread_id=eq.${encodeURIComponent(reading.spread_id)}&order=position_number.asc`)))
        ])
        : [[], [], []];
      const positionLabels = positionLabelsBySpread.flat();
      for (const reading of readings || []) {
        const readingPositions = (positions || []).filter((position) => position.reading_id === reading.id).sort((a, b) => a.position_number - b.position_number).map((position) => {
          const card = (cards || []).find((item) => item.catalog_version_id === reading.catalog_version_id && item.card_id === position.card_id);
          const editorial = card?.cultural_attributes || {};
          const spreadPosition = positionLabels.find((item) => item.catalog_version_id === reading.catalog_version_id && item.spread_id === reading.spread_id && item.position_number === position.position_number);
          return {
            position: position.position_number,
            positionKey: spreadPosition?.position_key || null,
            positionLabel: spreadPosition?.label || null,
            cardId: position.card_id,
            orientation: position.orientation,
            meaningLabel: position.orientation === 'reversed'
              ? editorial.group ? 'Quando há desequilíbrio' : 'Significado editorial para a posição invertida'
              : 'Significado editorial principal',
            reflection: position.reflection || null,
            name: card?.official_name || position.card_id,
            editorialTitle: card?.editorial_title || null,
            keywords: card?.keywords || [],
            theme: editorial.theme || null,
            reflectionQuestion: editorial.reflection_question || null,
            text: position.orientation === 'reversed' ? card?.reversed_text : card?.force_text
          };
        });
        const ref = readingRefs.find((item) => item.source_id === reading.id);
        const catalogVersion = (catalogVersions || []).find((item) => item.id === reading.catalog_version_id)?.version || reading.catalog_version_id;
        sources.push({ sourceId: reading.id, sourceType: 'reading', sourceVersion: ref?.source_version || reading.version, occurredAt: reading.completed_at || reading.created_at, title: reading.spread_id, body: reading.intention || '', reading: { spreadId: reading.spread_id, catalogVersion, cards: readingPositions } });
      }
    }
    if (firstListeningRefs.length) {
      const firstListeningRows = await this.request(`first_listening?select=user_id,status,questionnaire_version,answers,intention,completed_at,updated_at&user_id=eq.${report.user_id}&status=eq.completed&limit=1`);
      const firstListening = firstListeningRows?.[0];
      if (firstListening) {
        const ref = firstListeningRefs[0];
        sources.push({
          sourceId: firstListening.user_id,
          sourceType: 'first_listening',
          sourceVersion: ref?.source_version || firstListening.questionnaire_version,
          occurredAt: firstListening.completed_at || firstListening.updated_at,
          title: 'Primeira Escuta',
          body: JSON.stringify({ answers: firstListening.answers || {}, intention: firstListening.intention || null })
        });
      }
    }
    const consents = await this.request(`consents?select=scope,granted_at,revoked_at&user_id=eq.${report.user_id}&purpose=eq.journey_ai&policy_version=eq.journey-ai-v1&limit=1`);
    const consent = consents?.[0];
    return {
      report: { id: report.id, status: report.status, reportType: report.report_type, windowStart: report.window_start, windowEnd: report.window_end, campaignSlug: report.campaign_slug },
      sources,
      consent: {
        granted: Boolean(consent?.granted_at && !consent?.revoked_at),
        includeDiary: consent?.scope?.include_diary !== false,
        includeDreams: consent?.scope?.include_dreams === true,
        includeReadings: consent?.scope?.include_readings !== false,
        includeFirstListening: Boolean(consent?.granted_at && !consent?.revoked_at)
      }
    };
  }

  async finishJourneyReportJob({ jobId, executionToken, status, output = null, errorCode = null, modelVersion = null, promptVersion = null, inputVersions = null, tokenUsage = null, latencyMs = null }) {
    return this.rpc('finish_journey_report_job', {
      p_job_id: jobId,
      p_execution_token: executionToken,
      p_status: status,
      p_output: output,
      p_error_code: errorCode,
      p_model_version: modelVersion,
      p_prompt_version: promptVersion,
      p_input_versions: inputVersions,
      p_token_usage: tokenUsage,
      p_latency_ms: latencyMs
    });
  }

  async finishAccountDeleteJob({ jobId, executionToken, status, errorCode = null }) {
    return this.rpc('finish_account_delete_job', {
      p_job_id: jobId,
      p_execution_token: executionToken,
      p_status: status,
      p_error_code: errorCode
    });
  }
}
