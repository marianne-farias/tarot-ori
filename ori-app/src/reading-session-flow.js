// Enrollment and tagging must finish before any card is revealed.
// Keep a newly created session on the draft so retries reuse its original draw.
export async function prepareReadingSession({draft, enroll, create, tag, persist}) {
  if(draft.campaignSlug && !await enroll(draft.campaignSlug)) {
    throw Object.assign(Error('campaign_participant_required'),{code:'P0005'});
  }
  if(!draft.serverSessionId) {
    const {data,error}=await create(draft);
    if(error)throw error;
    const row=Array.isArray(data)?data[0]:data;
    if(!row?.session_id)throw Error('reading_not_found');
    draft.serverSessionId=row.session_id;
    draft.serverTotal=row.total;
    persist();
  }
  if(draft.campaignSlug && !draft.campaignTagged) {
    const {error}=await tag(draft.serverSessionId,draft.campaignSlug);
    if(error)throw error;
    draft.campaignTagged=true;
    persist();
  }
}
