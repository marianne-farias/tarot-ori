import {paymentErrorMessage} from './payment-errors.js';
import {campaignExperienceActive,loginDestination} from '../shared/site-mode.js';
import {pollBillingConfirmation} from './billing-confirmation.js';
import {cards,byId,allKnownCardIds,questions,spreads as legacySpreads,mvpCards,mvpSpreads} from '../shared/catalog.js';
import {DEFAULT_CAMPAIGN_CONFIG,normalizeCampaignConfig,campaignPhase as configuredCampaignPhase} from '../shared/campaign.js';
const authFlowApi=await import('./supabase.js');
import {STORAGE_KEY,freshState,localDate,drawCards,drawOrientations,escapeHTML as esc,loadState,validateState as validateStateCore} from '../shared/core.js';
import {icon} from './icons.js';
import {prepareReadingSession} from './reading-session-flow.js';
import {pollReadingStatus,waitForVisiblePage} from './reading-polling.js';
import {renderBillingOffers} from './billing-view.js';
import {renderRefundPanel} from './refund-view.js';
import {createBenefitsClient} from './benefits-client.js';
import {benefitStatus,benefitActions,renderJourneyBenefits,journeyBenefitOptions} from './benefits-view.js';
const commercialBenefits=createBenefitsClient({fetchSnapshot:()=>authFlowApi.fetchCommercialBenefits()});
let benefitsRefreshPending=false,oriReportPeriod='monthly',oriReportError='',commercialViewOwner=null;
function benefitsState(){return commercialBenefits.state(authSession?.user?.id);}
async function refreshBenefits(force=false){if(benefitsRefreshPending||!authSession)return;benefitsRefreshPending=true;await commercialBenefits.load(authSession.user.id,{force});benefitsRefreshPending=false;render();}
function ensureBenefits(){const snapshot=benefitsState();if((!snapshot.items||snapshot.stale)&&!snapshot.error&&!benefitsRefreshPending)void refreshBenefits();return snapshot;}
function commercialJourneyLanding(){const snapshot=ensureBenefits();if(!billingCatalogLoaded&&!billingCatalogPending)void loadBillingCatalog();return shell(heading('JORNADA DO ORI','Um novo olhar para o seu percurso.','Escolha o período que deseja revisitar.')+renderJourneyBenefits(snapshot.items,{loading:!snapshot.items&&!snapshot.error,error:Boolean(snapshot.error),salesOpen:billingCatalog?.salesOpen,products:billingCatalog?.products||[]}),'journey');}
import {hasOfficialOriPlus} from '../shared/billing-access.js';
import {admitJourneyQuestion,cancelOriPlusSubscription,createDiaryEntry,createOriPlusCheckout,createReadingSession,deleteDiaryEntry,exportAccountData,fetchAccount,fetchBillingStatus,fetchCampaignConfig,fetchPublishedCardCatalog,fetchSavedReadings,getReadingInterpretationStatus,getJourneyReportStatus,getCampaignJourneyReports,getCampaignParticipant,getCurrentSession,getJourneyQuestion,getLatestJourneyQuotaReservation,getJourneyReport,getLatestJourneyReport,getReadingSession,importLegacyReading,joinCampaign,readableAuthError,readableReadingError,requestAccountDeletion,requestJourneyReport,saveFirstListening,saveJourneyConsent,saveProfile,sendAccessCode,signOut,subscribeToAuthChanges,supabaseConfigured,syncPersonalState,tagReadingCampaign,updateDiaryEntry,verifyAccessCode,revealReadingPosition,setReadingSaved,billingApiUrl} from './supabase.js';
const app=document.querySelector('#app');
const spreads=mvpSpreads;
const allSpreads=[...mvpSpreads,...legacySpreads];
const validateState=(value,ids)=>validateStateCore(value,new Set([...allKnownCardIds,...ids]));
let libraryCards=cards,libraryCardById={...byId};
if(supabaseConfigured)void fetchPublishedCardCatalog().then(({data,error})=>{if(error||!data?.length)return;libraryCards=data.map(card=>({...byId[card.id],...card,groupName:card.groupName||byId[card.id]?.groupName||card.group,question:card.question||byId[card.id]?.question||'',practice:card.practice||byId[card.id]?.practice||'',reversed:card.reversedText||byId[card.id]?.reversed||''}));const activeCardsById=Object.fromEntries(libraryCards.map(card=>[card.id,card]));Object.assign(byId,activeCardsById);libraryCardById={...byId,...activeCardsById};if(['library','card'].includes(route().split('/')[0]))render();}).catch(error=>console.warn('[Tarot Ori] Biblioteca publicada indisponível; usando catálogo local.',error));
let legacyCacheUnreadable=false,legacyRemoteHydrated=false,state;
try{state=loadState(localStorage,new Set(allKnownCardIds));}catch{state=freshState();legacyCacheUnreadable=true;}
state.aiConsent={granted:Boolean(state.aiConsent?.granted),includeDiary:state.aiConsent?.includeDiary!==false,includeDreams:Boolean(state.aiConsent?.includeDreams),includeReadings:state.aiConsent?.includeReadings!==false};
state.campaign={slug:state.campaign?.slug||null,joinedAt:state.campaign?.joinedAt||null};
let campaignConfig=DEFAULT_CAMPAIGN_CONFIG,campaignReady=!supabaseConfigured,campaignParticipant=null,campaignBusy=false,campaignMomentLaunchInProgress=false;
let intro=0,listenStep=-2,listenAnswers={...state.profile.answers},draw=null,deckFilter='all',search='',favoriteOnly=false,journalFilter='all',journalSearch='',entryDraft=null,toastTimer,campaignMomentError='',campaignIntentionNudgeDismissed=false;
let authStage='email',authEmail='',authBusy=false,authError='',authCooldownUntil=0,authSession=null,authReady=!supabaseConfigured,readingBusy=false,readingError='',journeyQuestion=null,journeyBusy=false,journeyError='',journeyPollTimer=null,campaignReport=null,campaignReports=[],campaignReportAccess=null,campaignReportLoaded=false,campaignReportBusy=false,campaignReportPollTimer=null,campaignReportsUserId=null,personalStateSyncQueue=Promise.resolve();
try { const pending=JSON.parse(sessionStorage.getItem('ori-pending')||'null'); if(pending?.draw&&allSpreads.some(x=>x.id===pending.draw.spread)&&(!pending.draw.cards||pending.draw.serverSessionId||pending.draw.cards.every(id=>byId[id])))draw=pending.draw; if(pending?.entryDraft)entryDraft=pending.entryDraft; } catch {}
function savePending(){try{sessionStorage.setItem('ori-pending',JSON.stringify({draw,entryDraft}));}catch{}}
const uid=()=>crypto.randomUUID();
const dateLabel=(value,short=false)=>new Date(value).toLocaleDateString('pt-BR',{day:'numeric',month:short?'short':'long',...(!short?{year:'numeric'}:{})});
const todayLabel=()=>new Date().toLocaleDateString('pt-BR',{weekday:'long',day:'numeric',month:'long'});
const btn=(text,action,cls='primary',extra='')=>`<button class="btn ${cls}" data-action="${action}" ${extra}>${text}</button>`;
function toast(text){const el=document.querySelector('#toast');el.textContent=text;el.classList.add('visible');clearTimeout(toastTimer);toastTimer=setTimeout(()=>el.classList.remove('visible'),3600);}
function commit(){return true;}
function appBasePath(){return location.pathname==='/trinca'||location.pathname.startsWith('/trinca/')?'/trinca':location.pathname==='/login'||location.pathname.startsWith('/login/')?'/login':'';}
function isLoginEntry(){return appBasePath()==='/login';}
function requestedLoginReturn(){
  if(window.__TAROT_ORI_SITE_MODE__!=='app')return null;
  try{
    const target=new URLSearchParams(location.search).get('next');
    if(target==='/profile')sessionStorage.setItem('ori-login-return','/profile');
    return sessionStorage.getItem('ori-login-return')==='/profile'?'/profile':null;
  }catch{return new URLSearchParams(location.search).get('next')==='/profile'?'/profile':null;}
}
function loginRouteFor(onboarded){const destination=loginDestination({onboarded,campaign:campaignLocksHome(),preview:Boolean(internalCampaignPreview()),next:requestedLoginReturn()});if(destination==='profile'){try{sessionStorage.removeItem('ori-login-return');}catch{}}return destination;}
function afterLoginRoute(){return loginRouteFor(state.onboarded);}
function afterFirstListeningRoute(){return loginRouteFor(true);}
requestedLoginReturn();
const campaignPreviewPhases=new Set(['prelaunch','activation','analysis','closing','retention','ended']);
function internalCampaignPreview(){if(appBasePath()!=='/trinca')return null;const value=new URLSearchParams(location.search).get('campaign-preview');return campaignPreviewPhases.has(value)?value:null;}
function internalOriginalAppMode(){if(appBasePath()!=='/trinca'||internalCampaignPreview())return false;const params=new URLSearchParams(location.search);return params.get('ori-mode')==='original'||currentPathRoute().split('?')[0]==='home';}
function internalCampaignPreviewDay(){const phase=internalCampaignPreview();if(!phase)return null;const value=new URLSearchParams(location.search).get('campaign-preview-day'),day=Number(value?.slice(-2));if(/^2026-12-(2[0-9]|3[01])$/.test(value||'')&&((phase==='activation'&&day>=20&&day<=25)||(phase==='analysis'&&day>=26&&day<=29)||(phase==='closing'&&day>=30&&day<=31)))return value;return phase==='activation'?'2026-12-20':phase==='analysis'?'2026-12-26':phase==='closing'?'2026-12-30':null;}
const INTERNAL_CAMPAIGN_PREVIEW_SLUG='jornada-2027-preview';
function campaignConfigSlug(){return internalCampaignPreview()?INTERNAL_CAMPAIGN_PREVIEW_SLUG:DEFAULT_CAMPAIGN_CONFIG.slug;}
function campaignPhase(config=campaignConfig,now=new Date()){const preview=internalCampaignPreview();return config===campaignConfig&&preview?preview:configuredCampaignPhase(config,now);}
function currentCampaignPhase(){return campaignPhase(campaignConfig);}
function campaignActivationLimited(){return campaignModeActive()&&currentCampaignPhase()==='activation';}
function campaignModeActive(){return campaignExperienceActive({mode:window.__TAROT_ORI_SITE_MODE__,original:internalOriginalAppMode(),preview:Boolean(internalCampaignPreview()),status:campaignConfig.status,phase:currentCampaignPhase()});}
function campaignLocksHome(){return campaignModeActive();}
function addCampaignReturnLink(html){return campaignModeActive()?html.replace('<main id="main" tabindex="-1">','<main id="main" tabindex="-1"><a class="text-link back-link campaign-return" href="#campaign">'+icon('back')+' Voltar à Jornada 2027</a>'):html;}
function campaignRouteAllowed(value){const path=String(value||'').split('?')[0].replace(/^\/+|\/+$/g,'');if(path==='listen')return !state.onboarded;if(['campaign','campaign/moment','campaign/readings','campaign/report','campaign/intention','campaign/closing','journal','history','profile','about'].includes(path))return true;if(path.startsWith('journal/'))return true;if(path.startsWith('reading/')){const id=path.split('/')[1];const reading=state.readings.find(item=>item.id===id);return Boolean(reading&&reading.campaignSlug===campaignConfig.slug&&(['daily','ori-journey'].includes(reading.spread)||internalCampaignPreview()));}if(path==='draw')return Boolean(draw&&draw.campaignSlug===campaignConfig.slug&&(['daily','ori-journey'].includes(draw.spread)||internalCampaignPreview()));return false;}
function currentPathRoute(){let pathname=location.pathname,base=appBasePath();if(base)pathname=pathname.slice(base.length);if(pathname==='/')pathname='';else pathname=pathname.replace(/^\/+/, '');if(base==='/login'&&!pathname)pathname='auth';return pathname+location.search;}
function hasExplicitAppRoute(){return Boolean(currentPathRoute().split('?')[0]);}
function isSupabaseAuthCallbackUrl(){const query=new URLSearchParams(location.search),hash=new URLSearchParams(location.hash.replace(/^#/,'')),hasError=params=>params.has('error')||params.has('error_code')||params.has('error_description');return query.has('code')||query.has('token_hash')||hasError(query)||(hash.has('access_token')&&hash.has('refresh_token'))||hasError(hash);}
function currentRoutePath(){if(location.hash&&!isSupabaseAuthCallbackUrl()){const raw=location.hash.slice(1),index=raw.indexOf('?');return index<0?raw:raw.slice(0,index)+raw.slice(index);}return currentPathRoute();}
function routeTarget(route){const index=route.indexOf('?'),pathname=index<0?route:route.slice(0,index),query=index<0?'':route.slice(index),base=appBasePath();if(base==='/login')return pathname==='auth'||pathname==='login'?`/login${query}`:`/${pathname}${query}`;return `${base}/${pathname}${query}`;}
function navigate(route){const preview=internalCampaignPreview(),previewDay=internalCampaignPreviewDay(),original=internalOriginalAppMode();if(route.startsWith('journey/')&&!route.includes('?')&&location.search.includes('?campaign='))route+=location.search.slice(location.search.indexOf('?campaign='));if(preview&&!route.includes('campaign-preview='))route+=`${route.includes('?')?'&':'?'}campaign-preview=${encodeURIComponent(preview)}`;if(previewDay&&!route.includes('campaign-preview-day='))route+=`${route.includes('?')?'&':'?'}campaign-preview-day=${encodeURIComponent(previewDay)}`;if(original&&!route.includes('ori-mode='))route+=`${route.includes('?')?'&':'?'}ori-mode=original`;const target=routeTarget(route);if(`${location.pathname}${location.search}`===target)render();else{history.pushState({},'',target);render();}}
const protectedRoutes=['listen','home','read','draw','reading','library','card','journal','history','journey','journey-report','profile','about'];
function isProtectedRoute(value){return protectedRoutes.some(prefix=>value===prefix||value.startsWith(`${prefix}/`)||value.startsWith(`${prefix}?`));}
if(location.pathname.startsWith('/login/'))history.replaceState({},'',`${location.pathname.slice('/login'.length)||'/'}${location.search}${location.hash}`);
if(location.hash&&!isSupabaseAuthCallbackUrl()){const legacy=location.hash.slice(1);const target=routeTarget(legacy);history.replaceState({},'',target);}
function route(){const requested=currentPathRoute(),requestedPath=requested.split('?')[0],fallback=state.onboarded?(campaignLocksHome()?'campaign':'home'):'splash',campaignRequested=requestedPath==='campaign'||requestedPath.startsWith('campaign/')||internalCampaignPreview()||(campaignActivationLimited()&&!campaignRouteAllowed(requested));if(!authSession&&campaignRequested){if(authReady&&!isLoginEntry())window.location.replace('/login');return 'auth';}if(authSession&&campaignRequested&&!state.onboarded&&!internalCampaignPreview())return 'listen';if(supabaseConfigured&&authReady&&!authSession&&isProtectedRoute(requested||fallback))return 'auth';if(supabaseConfigured&&!authReady&&isProtectedRoute(requested))return 'auth';if(campaignLocksHome()&&requestedPath==='home'&&!internalOriginalAppMode()){history.replaceState({},'',routeTarget('campaign'));return 'campaign';}if((campaignActivationLimited()||internalCampaignPreview())&&!campaignRouteAllowed(requested))return 'campaign';return requested||fallback;}
document.addEventListener('click',event=>{const link=event.target.closest('a[href^="#"]');if(!link||!app.contains(link))return;const target=link.getAttribute('href').slice(1);if(!target)return;event.preventDefault();navigate(target);},true);
function brand(){return '<img class="brand-logo" src="/capture-assets/logo.png" alt="Tarot Ori">';}
const navItems=[['home','home','Início'],['read','cards','Tiragens'],['journal','book','Diário'],['journey','spark','Jornada'],['library','library','Biblioteca']];
function visibleNavItems(){if(campaignLocksHome()||internalCampaignPreview())return [['campaign','spark','Jornada 2027'],['campaign/readings','cards','Tiragens'],['journal','book','Diário']];return navItems;}
function shell(content,active='home'){
 const items=visibleNavItems(),homeTarget=campaignLocksHome()||internalCampaignPreview()?'campaign':'home';return `<div class="app-shell"><aside class="sidebar"><a href="#${homeTarget}" class="brand" aria-label="Tarot Ori — Início">${brand()}</a><div class="nav-label">SUA JORNADA</div><nav aria-label="Navegação principal">${items.map(([id,ico,label])=>`<a href="#${id}" ${active===id?'aria-current="page"':''}>${icon(ico)}<span>${label}</span>${active===id?'<span class="nav-dot"></span>':''}</a>`).join('')}</nav><div class="sidebar-bottom"><p>O caminho começa<br>na sua própria escuta.</p><div class="small-ornament">— ✦ —</div><a href="#profile" class="profile-link ${active==='profile'?'selected':''}"><span class="avatar">${state.profile.name?esc(state.profile.name[0].toUpperCase()):icon('user')}</span><span>${esc(state.profile.name||'Seu espaço')}<small>Perfil e preferências</small></span>${icon('chevron')}</a></div></aside><div class="workspace"><header class="topbar"><a href="#${homeTarget}" class="mobile-brand"><img src="/capture-assets/logo.png" alt="Tarot Ori"></a><span class="topbar-date">${todayLabel()}</span><a href="#profile" class="icon-button" aria-label="Abrir seu espaço">${icon('user')}</a></header><main id="main" tabindex="-1">${content}</main><footer class="page-footer"><img class="page-footer-logo" src="/capture-assets/logo.png" alt="Tarot Ori"><span>Um encontro com a sua própria sabedoria.</span><a href="#about">Sobre o Tarot Ori</a></footer></div><nav class="mobile-nav" aria-label="Navegação no celular">${items.map(([id,ico,label])=>`<a href="#${id}" ${active===id?'aria-current="page"':''}>${icon(ico)}<span>${label}</span></a>`).join('')}</nav></div>`;
}
function heading(kicker,title,description='',action=''){return `<div class="page-heading"><div><p class="eyebrow">${kicker}</p><h1>${title}</h1>${description?`<p class="subtitle">${description}</p>`:''}</div>${action}</div>`;}
function splash(){return `<main class="splash-screen"><div class="splash-art"><img src="/assets/splash.webp" alt="Tarot Ori"></div><div class="splash-copy"><p class="eyebrow">UM ESPAÇO DE ESCUTA</p><h1>O que o seu Ori<br>já sabe?</h1><p>Um tempo para desacelerar, observar o que está vivo e encontrar um novo olhar para o seu caminho.</p><button class="splash-enter" data-action="splash-enter">Entrar ${icon('arrow')}</button></div></main>`;}
function welcome(){const screens=[{title:'Nem todas as respostas vêm de fora.',body:'Algumas já vivem<br>dentro de você.',image:''},{title:'Um espaço para ouvir sua própria sabedoria.',body:'Tire cartas. Registre sonhos.<br>Escreva intuições. Acompanhe sua jornada.',image:'onboarding-cards'},{title:'Os orixás não conduzem sua história.',body:'Eles representam forças ancestrais que atravessam a jornada do seu ori.',image:'onboarding-woman'}];const s=screens[intro];return `<div class="entrance"><aside class="entrance-aside"><div class="brand">${brand()}</div><div class="entrance-quote"><span class="eyebrow">UM TEMPO PARA VOCÊ</span><h2>O que o seu Ori<br>já sabe?</h2><p>Um espaço de reflexão,<br>presença e autoconhecimento.</p></div><span class="small-ornament">✦ &nbsp; A SUA JORNADA COMEÇA POR DENTRO &nbsp; ✦</span></aside><main class="onboarding" style="--intro-image:url('/assets/mist.webp')"><div class="intro-brand">TAROT ORI</div>${s.image?`<img class="onboard-art" src="/assets/${s.image}.webp" alt="${intro===1?'Cartas do Tarot Ori':'Figura contemplativa em tons dourados'}">`:'<div class="intro-symbol">☼</div>'}<div class="onboard-copy"><h1>${s.title}</h1><p>${s.body}</p></div><div class="onboard-bottom">${btn(intro===2?'Começar':'Continuar','intro-next')}<div class="dots" aria-label="Etapa ${intro+1} de 3">${screens.map((_,i)=>`<button data-action="intro-dot" data-index="${i}" aria-label="Ir para etapa ${i+1}" ${i===intro?'aria-current="step"':''}></button>`).join('')}</div>${btn('Já tenho uma conta · Entrar','auth-open','text')}</div></main></div>`;}
function authPage(){const codeStage=authStage==='code',authCooldown=authCooldownUntil>Date.now();return `<div class="entrance"><aside class="entrance-aside"><div class="brand">${brand()}</div><div class="entrance-quote"><span class="eyebrow">UM ESPAÇO SEU</span><h2>Volte para<br>o seu Ori.</h2><p>Entre com segurança<br>e continue sua jornada.</p></div><span class="small-ornament">✦ &nbsp; SUAS PALAVRAS, NO SEU TEMPO &nbsp; ✦</span></aside><main class="onboarding auth-onboarding" style="--intro-image:url('/assets/mist.webp')"><div class="intro-brand">TAROT ORI</div><div class="auth-symbol">✦</div><div class="onboard-copy"><p class="eyebrow">${codeStage?'CONFIRME SEU E-MAIL':'ENTRAR OU CRIAR CONTA'}</p><h1>${codeStage?'Confirme seu e-mail.':'Sua jornada continua aqui.'}</h1><p>${codeStage?`Enviamos um código de acesso ou um link de confirmação para <strong>${esc(authEmail)}</strong>.`:'Digite seu e-mail. Enviaremos um código ou link de acesso, sem senha.'}</p></div><form id="auth-form" class="auth-form"><label for="auth-email">Seu e-mail</label><input id="auth-email" name="email" type="email" autocomplete="email" inputmode="email" required placeholder="voce@exemplo.com" value="${esc(authEmail)}" ${codeStage?'readonly':''}>${codeStage?'<label for="auth-token">Código do e-mail <small>(8 dígitos)</small></label><input id="auth-token" name="token" type="text" inputmode="numeric" autocomplete="one-time-code" pattern="[0-9]{8}" minlength="8" maxlength="8" placeholder="00000000"><p class="auth-help">Se o e-mail trouxer um botão de confirmação, clique nele para concluir o acesso.</p>':''}${authError?`<p class="auth-error" role="alert">${esc(authError)}</p>`:''}<button class="btn primary wide" type="submit" ${authBusy||authCooldown?'disabled':''}>${authBusy?'Aguarde…':authCooldown?'Aguarde alguns segundos…':codeStage?'Confirmar com código':'Enviar acesso '+icon('arrow')}</button></form><div class="auth-links">${codeStage?btn('Usar outro e-mail','auth-edit-email','text'):''}${codeStage?btn('Enviar novamente','auth-resend','text'):''}${btn('Voltar','auth-back','text')}</div></main></div>`;}
function listening(){
 if(listenStep===-2)return entrancePanel(`<img class="listening-art" src="/assets/listening.webp" alt="Sol dourado envolto por movimentos suaves"><p class="eyebrow">UM PRIMEIRO ENCONTRO</p><h1>Primeira<br>Escuta</h1><p class="serif-text">Antes da sua primeira leitura…</p><p>Gostaríamos de conhecer um pouco da sua caminhada.</p><p>Você pode responder agora ou deixar para depois.</p><div class="stack-actions">${btn('Começar','listen-start')}${btn('Agora não','listen-skip','text')}</div>`,'listening-cover');
 if(listenStep===-1)return entrancePanel(`<img class="portrait-art" src="/assets/portrait.webp" alt="Ilustração delicada de uma figura em contemplação"><h1>Não existe<br>resposta certa.</h1><p class="serif-text">Aqui, você não precisa impressionar ninguém.</p><p>Responda apenas o que fizer sentido para você hoje.</p><div class="stack-actions">${btn('Continuar '+icon('arrow'),'listen-next')}${btn('Deixar para depois','listen-skip','text')}</div>`);
 if(listenStep===7)return entrancePanel(`<img class="final-art" src="/assets/eclipse.webp" alt="Eclipse em tons de dourado"><p class="eyebrow">UM NOVO ENCONTRO COM VOCÊ</p><h1>Sua jornada<br>começa agora.</h1><p class="serif-text">Não existe um caminho certo. Existe apenas o caminho que o seu Ori está pronto para percorrer.</p><form id="name-form"><label for="first-name">Como você gostaria de ser chamada(o)? <small>(opcional)</small></label><input id="first-name" name="name" maxlength="50" autocomplete="given-name" placeholder="Seu nome" value="${esc(state.profile.name)}"><button class="btn primary" type="submit">Entrar no Tarot Ori ${icon('arrow')}</button></form><p class="local-note">Nesta versão, sua jornada fica salva neste navegador.</p>`,'final-cover');
 const q=questions[listenStep];const selected=listenAnswers[q?.key];return entrancePanel(`<div class="question-top">${btn(icon('back'),'listen-back','icon-button','aria-label="Voltar à pergunta anterior"')}<span>PRIMEIRA ESCUTA</span>${btn('Pular','listen-skip','text')}</div><div class="step-line"><span></span>••✦<span></span></div><p class="step-count">${String(listenStep+1).padStart(2,'0')} <small>/ 07</small></p><div class="progress-track"><div style="width:${(listenStep+1)/7*100}%"></div></div>${listenStep===6?`<h1>Existe alguma intenção que você gostaria de guardar hoje?</h1><p>(opcional)</p><label class="sr-only" for="intention">Sua intenção</label><textarea id="intention" maxlength="5000" placeholder="Escreva apenas se desejar.">${esc(listenAnswers.intention||'')}</textarea>`:`<h1>${q.title}</h1><p class="question-subtitle">${q.subtitle}</p><div class="${q.multi?'word-grid':'options'}" role="group" aria-label="${esc(q.subtitle)}">${q.options.map((o,i)=>{const isSelected=q.multi?(Array.isArray(selected)&&selected.includes(o)):selected===o;return `<button class="${isSelected?'chosen':''}" data-action="answer" data-index="${i}" aria-pressed="${isSelected}">${q.multi?icon(['sun','moon','leaf','spark','heart'][i%5]):'<span class="gold">✦</span>'}<span>${o}</span>${isSelected&&!q.multi?icon('check'):''}</button>`;}).join('')}</div>`}<div class="stack-actions question-actions">${btn(listenStep===6?'Guardar intenção':'Continuar '+icon('arrow'),'listen-next')}${btn(listenStep===6?'Agora não':'Pular esta pergunta','question-skip','text')}</div>`,'question-panel');
}
function entrancePanel(content,cls=''){const pageClass=cls.includes('question-panel')?' listening-question-page':'';return `<div class="listening-page${pageClass}"><aside class="listening-context"><div class="brand">${brand()}</div><div class="listening-context-copy"><span class="eyebrow">UM TEMPO PARA VOCÊ</span><h2>O que o seu Ori<br>já sabe?</h2><p>Um espaço de reflexão,<br>presença e autoconhecimento.</p></div><span class="small-ornament">✦ &nbsp; A SUA JORNADA COMEÇA POR DENTRO &nbsp; ✦</span></aside><a href="#home" class="close-listening icon-button" aria-label="Voltar ao início">${icon('close')}</a><main class="listening-panel ${cls}">${content}</main></div>`;}
function home(){const daily=byId[state.daily[localDate()]],name=state.profile.name?`, ${esc(state.profile.name)}`:'';const latest=state.readings.slice(0,3);return shell(`${heading('SEU ENCONTRO COM O PRESENTE',`Que bom ter você aqui${name}.`,'Respire. Este momento é seu.')}<section class="daily-hero"><div class="daily-copy"><div class="eyebrow">${icon('sun')} CARTA DO DIA <span class="hairline"></span></div><h2>${daily?daily.name:'O que pede sua<br>atenção hoje?'}</h2><p>${daily?daily.keywords:'Uma carta, um convite à escuta.<br>Encontre um novo olhar para o seu momento.'}</p>${btn((daily?'Revisitar minha carta':'Revelar minha carta')+' '+icon('arrow'),'daily')}<span class="daily-caption">${daily?'A mesma carta acompanha você ao longo do dia.':'Sem pressa. Sem respostas prontas.'}</span></div><div class="daily-art" aria-hidden="true"><div class="orbit orbit-one"></div><div class="orbit orbit-two"></div><span class="art-sun">☼</span><img class="hero-card back-card" src="/assets/card-back.webp" alt=""><img class="hero-card front-card" src="${daily?daily.image:'/assets/cards/oraculo-ori/jornada-20.webp'}" alt=""><span class="art-spark">✦</span></div></section><section class="checkin-section"><div><p class="eyebrow">UM INSTANTE DE PRESENÇA</p><h3>Como você chega hoje?</h3></div><div class="moods">${['Em paz','Com dúvidas','Sensível','Com energia','Em mudança'].map((m,i)=>`<button class="mood ${state.checkins[localDate()]===m?'active':''}" data-action="mood" data-value="${m}" aria-pressed="${state.checkins[localDate()]===m}">${icon(['leaf','moon','heart','sun','spark'][i])}<span>${m}</span></button>`).join('')}</div></section><div class="section-title"><h2>Seu espaço de escuta</h2><span>Pequenos encontros, novos olhares.</span></div><div class="action-grid"><a href="#read" class="action-card"><span class="tile-icon">${icon('cards')}</span><span class="eyebrow">ABRIR POSSIBILIDADES</span><h3>Uma nova tiragem</h3><p>Leve uma pergunta. Receba um convite à reflexão.</p><span class="action-link">Encontrar um caminho ${icon('arrow')}</span></a><a href="#journal/new" class="action-card"><span class="tile-icon">${icon('book')}</span><span class="eyebrow">GUARDAR O QUE FICA</span><h3>Meu diário</h3><p>Um lugar para seus sonhos, intuições e descobertas.</p><span class="action-link">Escrever um registro ${icon('arrow')}</span></a><a href="#library" class="action-card"><span class="tile-icon">${icon('spark')}</span><span class="eyebrow">CONHECER OS SÍMBOLOS</span><h3>As cartas do Ori</h3><p>Explore as imagens e os sentidos de cada carta.</p><span class="action-link">Explorar a biblioteca ${icon('arrow')}</span></a></div>${!state.profile.listened?`<section class="listen-invite"><div>${icon('leaf')}<span><h3>Podemos conhecer um pouco de você?</h3><p>A Primeira Escuta está aqui, quando fizer sentido.</p></span></div><a href="#listen" class="btn outline">Começar ${icon('arrow')}</a></section>`:''}<div class="section-title"><h2>Os passos da sua jornada</h2><a href="#history" class="text-link">Ver histórico ${icon('arrow')}</a></div>${latest.length?`<div class="recent-grid">${latest.map(historyCard).join('')}</div>`:`<div class="empty-inline">${icon('leaf')}<p>Sua história começa no seu tempo.<br><span>Suas leituras aparecerão aqui.</span></p><a href="#read" class="text-link">Fazer minha primeira tiragem ${icon('arrow')}</a></div>`}`);}
function historyCard(r){return `<a href="#reading/${r.id}" class="history-card"><img src="${byId[r.cards[0]].image}" alt="${esc(byId[r.cards[0]].name)}"><div><span class="eyebrow">${r.spread==='daily'?'CARTA DO DIA':r.cards.length===1?'UMA ESCUTA':'UM CAMINHO'} · ${dateLabel(r.date,true)}</span><h3>${r.question?esc(r.question):byId[r.cards[0]].name}</h3><p>${r.cards.map(id=>byId[id].name).join(' · ')}</p></div>${icon('chevron')}</a>`;}
function spreadBenefitMarkup(id){const snapshot=benefitsState(),item=snapshot.items?.find(i=>i.productCode==='spread:'+id);return '<div class="spread-benefit">'+benefitStatus(item?.access,{loading:!snapshot.items&&!snapshot.error,error:Boolean(snapshot.error)})+benefitActions(item?.access,{salesOpen:billingCatalog?.salesOpen,product:billingCatalog?.products.find(p=>p.code==='spread:'+id)})+'</div>';}
function spreadChoiceMarkup(id){
 const access=benefitsState().items?.find(item=>item.productCode==='spread:'+id)?.access;
 if(!campaignModeActive()&&access?.requiresPayment&&!access.allowed)return `<details class="spread-purchase"><summary class="text-link action-link">Escolher esta tiragem ${icon('arrow')}</summary>${spreadBenefitMarkup(id)}</details>`;
 return `<button type="button" class="text-link action-link" data-action="choose-spread" data-value="${id}" ${!campaignModeActive()&&!access?.allowed?'disabled':''}>Escolher esta tiragem ${icon('arrow')}</button>${campaignModeActive()?'':spreadBenefitMarkup(id)}`;
}
function readPage(){if(authSession&&!campaignModeActive()){ensureBenefits();if(!billingCatalogLoaded&&!billingCatalogPending)void loadBillingCatalog();}return shell(`${heading('AS CARTAS COMO ESPELHO','Encontre um novo olhar.','Traga o que está vivo em você. Não é preciso ter uma pergunta perfeita.')}<div class="reading-intro"><div><span class="small-ornament">— ✦ —</span><h2>Uma pausa para<br>ouvir o seu Ori.</h2><p>As cartas não determinam seu caminho.<br>Elas abrem espaço para você refletir sobre ele.</p></div><div class="card-fan"><img src="/assets/card-back.webp" alt="Verso do Tarot Ori"><img src="/assets/card-back.webp" alt=""><img src="/assets/card-back.webp" alt=""></div></div><h2 class="section-heading">Como você deseja se escutar?</h2><div class="spread-grid">${spreads.map(s=>`<article class="commercial-spread-card spread-option"><span class="tile-icon">${icon(s.icon)}</span><span class="eyebrow">${s.count} ${s.count===1?'CARTA':'CARTAS'}</span><h3>${s.name}</h3><p>${s.description}</p><span class="position-preview">${s.positions.join(' · ')}</span>${spreadChoiceMarkup(s.id)}</article>`).join('')}</div><p class="quiet-note">Você pode guardar cada leitura e voltar a ela quando desejar.</p>`,'read');}
function firstRow(data){return Array.isArray(data)?data[0]:data;}
let campaignEnrollmentPromise=null,campaignEnrollmentError='';
async function ensureCampaignEnrollment(targetSlug=campaignConfig.slug,force=false){
  if(!supabaseConfigured||!authSession)return false;
  if(targetSlug!==campaignConfig.slug)return false;
  if(!force&&campaignParticipant?.campaign_slug===targetSlug&&campaignParticipant.status==='active')return true;
  if(campaignConfig.status!=='active'||Date.now()<Date.parse(campaignConfig.startsAt)||Date.now()>=Date.parse(campaignConfig.endsAt))return false;
  if(campaignEnrollmentPromise)return campaignEnrollmentPromise;
  campaignEnrollmentPromise=(async()=>{
    const {data,error}=await joinCampaign(targetSlug,null);
    if(error)throw error;
    const participant=firstRow(data);
    if(!participant?.campaign_slug)throw Error('campaign_enrollment_missing');
    campaignParticipant=participant;
    state.campaign={slug:participant.campaign_slug,joinedAt:participant.joined_at};
    campaignEnrollmentError='';
    commit();
    return true;
  })();
  try{return await campaignEnrollmentPromise;}
  catch(error){campaignEnrollmentError=String(error?.message||error?.code||'campaign_enrollment_failed');console.warn('[Tarot Ori] Campaign enrollment could not be synchronized.',{code:error?.code,message:error?.message});return false;}
  finally{campaignEnrollmentPromise=null;}
}
function uniqueReadings(readings=state.readings){const seen=new Set();return readings.filter(reading=>{const key=reading.remoteSessionId?`remote:${reading.remoteSessionId}`:`local:${reading.id}`;if(seen.has(key))return false;seen.add(key);return true;});}
function mergeRemoteReadings(rows=[]){const remoteById=new Map(rows.map(row=>[row.remoteSessionId,row]));const previous=uniqueReadings();const localLinked=previous.filter(reading=>reading.remoteSessionId&&remoteById.has(reading.remoteSessionId));const localOnly=previous.filter(reading=>!reading.remoteSessionId||!remoteById.has(reading.remoteSessionId));const synced=localLinked.map(reading=>({...remoteById.get(reading.remoteSessionId),id:reading.id,note:reading.note||''}));const missing=rows.filter(row=>!previous.some(reading=>reading.remoteSessionId===row.remoteSessionId));state.readings=uniqueReadings([...synced,...localOnly,...missing]).sort((a,b)=>Date.parse(b.date)-Date.parse(a.date));for(const reading of rows){if(reading.spread==='daily'&&reading.cards?.[0])state.daily[reading.localDay||localDate(new Date(reading.date))]=reading.cards[0];}linkDiaryEntriesToReadings();}
function applyRemotePersonalState(row){
  if(!row)return;
  if(Array.isArray(row.favorites))state.favorites=[...new Set(row.favorites.filter(id=>byId[id]))];
  if(row.daily&&typeof row.daily==='object'&&!Array.isArray(row.daily))state.daily={...row.daily};
  if(row.checkins&&typeof row.checkins==='object'&&!Array.isArray(row.checkins))state.checkins={...row.checkins};
}
async function syncPersonalStateRemote(){
  if(!supabaseConfigured||!authSession)return;
  personalStateSyncQueue=personalStateSyncQueue.then(async()=>{
    try{
      const {data,error}=await syncPersonalState({favorites:state.favorites,daily:state.daily,checkins:state.checkins});
      if(error)throw error;
      applyRemotePersonalState(firstRow(data));
      commit();
      accountSyncFailureNotified=false;
      return true;
    }catch{
      if(!accountSyncFailureNotified){toast('Não foi possível sincronizar suas preferências agora.');accountSyncFailureNotified=true;}
      return false;
    }
  });
  return personalStateSyncQueue;
}
async function importLegacyReadings(){
  if(!supabaseConfigured||!authSession)return false;
  let complete=true;
  for(const reading of state.readings.filter(item=>!item.remoteSessionId)){
    try{
      const {data,error}=await importLegacyReading(reading);
      if(error)throw error;
      const row=firstRow(data);
      if(!row?.session_id)throw Error('legacy_reading_not_imported');
      reading.remoteSessionId=row.session_id;
      reading.campaignSlug=reading.campaignSlug||null;
    }catch(error){
      complete=false;
      console.warn('[Tarot Ori] Legacy reading migration pending.',{id:reading.id,code:error?.code,message:error?.message});
    }
  }
  linkDiaryEntriesToReadings();
  return complete;
}
const hydrateAccountBase=hydrateAccount;hydrateAccount=async function(){
  const accountId=authSession?.user?.id;
  if(accountId&&state.accountId&&state.accountId!==accountId){
    state=freshState();
    state.accountId=accountId;
    listenAnswers={};
    draw=null;
    entryDraft=null;
  }
  await hydrateAccountBase();
  if(!supabaseConfigured||!authSession)return;
  state.accountId=accountId||state.accountId;
  const legacyReadingsComplete=await importLegacyReadings();
  const personalStateComplete=await syncPersonalStateRemote();
  try{const {data,error}=await fetchSavedReadings();if(error)return;mergeRemoteReadings(data||[]);commit();if(legacyReadingsComplete&&personalStateComplete)legacyRemoteHydrated=true;if(route()==='home')render();}catch{}
};
const saveDrawBase=saveDraw;saveDraw=async function(){const dailyDate=draw?.spread==='daily'?localDate(new Date(draw.date||Date.now())):null;const existingRemote=draw?.serverSessionId?state.readings.find(reading=>reading.remoteSessionId===draw.serverSessionId):null;const existingDaily=dailyDate?state.readings.find(reading=>reading.spread==='daily'&&localDate(new Date(reading.date))===dailyDate):null;const existing=existingRemote||existingDaily;if(existing){if(dailyDate&&existing.cards?.[0])state.daily[dailyDate]=existing.cards[0];draw.saved=existing.id;commit();savePending();navigate('reading/'+existing.id);return;}await saveDrawBase();if(dailyDate&&draw?.cards?.[0]){state.daily[dailyDate]=draw.cards[0];commit();}};
const revealServerPositionBase=revealServerPosition;revealServerPosition=async function(index){const isDaily=draw?.spread==='daily';await revealServerPositionBase(index);if(isDaily&&draw?.serverSessionId&&draw.revealed.length>=Number(draw.serverTotal||0)&&!draw.saved)await saveDraw();};
function withTimeout(promise, milliseconds=15000){let timer;return Promise.race([promise,new Promise((_,reject)=>{timer=setTimeout(()=>reject(Error('reading_timeout')),milliseconds)})]).finally(()=>clearTimeout(timer));}
async function hydrateServerReading(){if(!draw?.serverSessionId||!authSession)return;try{const {data,error}=await getReadingSession(draw.serverSessionId);if(error)throw error;const row=firstRow(data);if(!row)throw Error('reading_not_found');draw.serverTotal=row.total;draw.cards=Array(row.total).fill(null);draw.orientations=Array(row.total).fill('upright');draw.revealed=[];for(const position of row.revealed_positions||[]){const index=Number(position.position)-1;if(index>=0&&index<draw.cards.length){draw.cards[index]=position.card_id;draw.orientations[index]=position.orientation==='reversed'?'reversed':'upright';draw.revealed.push(index);}}draw.question=draw.question||row.intention||'';readingError='';}catch(error){readingError=readableReadingError(error);}}
async function startServerReading(){if(!draw||readingBusy)return;draw.serverPending=true;readingBusy=true;readingError='';render();try{await prepareReadingSession({draft:draw,enroll:slug=>withTimeout(ensureCampaignEnrollment(slug,true)),create:draft=>withTimeout(draft.campaignClosing&&!internalCampaignPreview()?authFlowApi.createCampaignClosingSession(draft.campaignSlug,draft.includeIntention):createReadingSession(draft.spread,draft.question||'')),tag:(id,slug)=>withTimeout(tagReadingCampaign(id,slug)),persist:savePending});draw.serverPending=false;await withTimeout(hydrateServerReading());if(readingError)throw Error('reading_not_found');if(draw.campaignSlug===campaignConfig.slug&&draw.spread==='daily'){readingBusy=false;savePending();if(draw.revealed.length>=Number(draw.serverTotal||0)){await saveDraw();return;}render();return;}for(let index=draw.revealed.length;index<Number(draw.serverTotal||0);index++){const {data,error}=await withTimeout(revealReadingPosition(draw.serverSessionId,index+1));if(error)throw error;const position=firstRow(data);if(!position?.card_id)throw Error('position_not_found');draw.cards[index]=position.card_id;draw.orientations[index]=position.orientation==='reversed'?'reversed':'upright';if(!draw.revealed.includes(index))draw.revealed.push(index);savePending();}readingBusy=false;savePending();if(draw.spread==='daily'){await saveDraw();return;}render();}catch(error){draw.serverPending=false;readingBusy=false;readingError=readableReadingError(error);render();}}
async function revealServerPosition(index){if(!draw?.serverSessionId||readingBusy||index!==draw.revealed.length)return;readingBusy=true;readingError='';render();try{const {data,error}=await withTimeout(revealReadingPosition(draw.serverSessionId,index+1));if(error)throw error;const row=firstRow(data);if(!row?.card_id)throw Error('position_not_found');draw.cards[index]=row.card_id;draw.orientations=draw.orientations||[];draw.orientations[index]=row.orientation==='reversed'?'reversed':'upright';if(!draw.revealed.includes(index))draw.revealed.push(index);readingBusy=false;savePending();render();}catch(error){readingBusy=false;readingError=readableReadingError(error);render();}}
function serverDrawPage(spread){if(draw.serverPending&&!draw.serverSessionId)return shell('<a href="#read" class="text-link back-link">'+icon('back')+' Tiragens</a>'+heading('UM ENCONTRO, NO SEU TEMPO','Preparando sua leitura.','O baralho está sendo organizado para você.')+'<div class="empty-state">'+icon('spark')+'<p>Aguarde um instante.</p></div>','read');const index=draw.revealed.length;if(index>=spread.count)return shell('<a href="#read" class="text-link back-link">'+icon('back')+' Tiragens</a>'+heading('LEITURA PRONTA','Observe o que ficou deste encontro.','Você pode ler e guardar esta tiragem no seu tempo.')+'<div class="center-actions">'+btn('Ler e guardar minha tiragem '+icon('arrow'),'finish-draw')+'</div>','read');const error=readingError?'<p class="auth-error" role="alert">'+esc(readingError)+'</p>':'';return shell('<a href="#read" class="text-link back-link">'+icon('back')+' Tiragens</a>'+heading((index+1)+' DE '+spread.count,spread.name,esc(spread.positions[index]))+'<div class="reveal-grid count-1"><div class="reveal-item"><span class="eyebrow">'+esc(spread.positions[index])+'</span><button class="reveal-card" data-action="reveal" data-index="'+index+'" aria-label="Revelar carta '+(index+1)+'"><img src="/assets/card-back.webp" alt="Carta virada"></button><h3>Uma escuta espera por você</h3></div></div>'+error+'<div class="center-actions">'+btn(readingBusy?'Revelando…':'Revelar esta carta '+icon('spark'),'reveal','primary','data-index="'+index+'" '+(readingBusy?'disabled':'') )+'</div>','read');}
function serverRevealedCards(spread){return draw.revealed.map(position=>{const card=byId[draw.cards[position]];if(!card)return '';const reversed=draw.orientations?.[position]==='reversed';return `<div class="reveal-item revealed"><span class="eyebrow">${esc(spread.positions[position])}</span><div class="reveal-card revealed"><img class="${reversed?'is-reversed':''}" src="${card.image}" alt="${esc(card.name)}${reversed?' — carta invertida':''}"></div><h3>${esc(card.name)}</h3><p class="eyebrow">${reversed?'INVERTIDA':'DIREITA'}</p></div>`;}).join('');}
const originalServerDrawPage=serverDrawPage;serverDrawPage=function(spread){if(draw.serverPending&&!draw.serverSessionId)return originalServerDrawPage(spread);const index=draw.revealed.length;const revealed=serverRevealedCards(spread);if(index>=spread.count)return shell('<a href="#read" class="text-link back-link">'+icon('back')+' Tiragens</a>'+heading('LEITURA PRONTA','Observe o que ficou deste encontro.','Você pode ler e guardar esta tiragem no seu tempo.')+'<div class="reveal-grid count-'+spread.count+'">'+revealed+'</div><div class="center-actions">'+btn('Ler e guardar minha tiragem '+icon('arrow'),'finish-draw')+'</div>','read');const error=readingError?'<p class="auth-error" role="alert">'+esc(readingError)+'</p>':'';return shell('<a href="#read" class="text-link back-link">'+icon('back')+' Tiragens</a>'+heading((index+1)+' DE '+spread.count,spread.name,esc(spread.positions[index]))+(revealed?'<div class="reveal-grid count-'+Math.max(1,draw.revealed.length)+'">'+revealed+'</div>':'')+'<div class="reveal-grid count-1"><div class="reveal-item"><span class="eyebrow">'+esc(spread.positions[index])+'</span><button class="reveal-card" data-action="reveal" data-index="'+index+'" aria-label="Revelar carta '+(index+1)+'"><img src="/assets/card-back.webp" alt="Carta virada"></button><h3>Uma escuta espera por você</h3></div></div>'+error+'<div class="center-actions">'+btn(readingBusy?'Revelando…':'Revelar esta carta '+icon('spark'),'reveal','primary','data-index="'+index+'" '+(readingBusy?'disabled':'') )+'</div>','read');};
function sequentialDrawPage(spread){const index=draw.revealed.length;if(index>=spread.count)return shell('<a href="#read" class="text-link back-link">'+icon('back')+' Tiragens</a>'+heading('CONVERSA COM O ORI','Observe o que ficou desta conversa.','Você percorreu as nove etapas no seu tempo.')+'<div class="center-actions">'+btn('Ler e guardar minha tiragem '+icon('arrow'),'finish-draw')+'</div>','read');const card=draw.cards[index];return shell('<a href="#read" class="text-link back-link">'+icon('back')+' Tiragens</a>'+heading((index+1)+' DE '+spread.count,spread.name,spread.positions[index])+'<div class="reveal-grid count-1"><div class="reveal-item"><span class="eyebrow">'+esc(spread.positions[index])+'</span><button class="reveal-card" data-action="reveal" data-index="'+index+'" aria-label="Revelar carta '+(index+1)+'"><img src="/assets/card-back.webp" alt="Carta virada"></button><h3>Uma escuta espera por você</h3></div></div><div class="center-actions">'+btn('Revelar esta carta '+icon('spark'),'reveal','primary','data-index="'+index+'"')+'</div>','read');}
function spreadCountLabel(count){return count===1?'uma carta':`${count} cartas`;}function drawPage(){if(!draw)return readPage();const spread=allSpreads.find(s=>s.id===draw.spread);if(draw.serverSessionId||draw.serverPending)return serverDrawPage(spread);if(!draw.cards)return shell(`<a href="#read" class="text-link back-link">${icon('back')} Tiragens</a><div class="narrow-page">${heading(`${spread.count} ${spread.count===1?'CARTA':'CARTAS'}`,spread.name,spread.description)}<div class="spread-briefing"><p class="eyebrow">${esc(spread.purpose)}</p><p>${esc(spread.whenToUse)}</p></div><form id="draw-form"><label for="reading-question">O que você gostaria de olhar hoje? <small>(opcional)</small></label><textarea id="reading-question" name="question" maxlength="500" placeholder="Escreva uma pergunta ou uma intenção…">${esc(draw.question||'')}</textarea><label for="reading-deck">Cartas para esta escuta</label><select id="reading-deck" name="deck" required><option value="oraculo-ori">Oráculo Ori · ${mvpCards.length} cartas</option></select><p class="field-help">Exemplo: “${esc(spread.exampleQuestion)}”</p><div class="ritual-preview"><img src="/assets/card-back.webp" alt="Verso do Tarot Ori"><span>Quando sentir que é o momento,<br>permita-se um novo olhar.</span></div><button class="btn primary wide" type="submit">Embaralhar e tirar ${spreadCountLabel(spread.count)} ${icon('spark')}</button></form></div>`,'read');return shell(`<a href="#read" class="text-link back-link">${icon('back')} Tiragens</a>${heading('UM ENCONTRO, NO SEU TEMPO',draw.cards.every((_,i)=>draw.revealed.includes(i))?'Observe o que ressoa em você.':'Toque nas cartas para revelar.',draw.question?esc(draw.question):'Respire. Há espaço para escutar.')}<div class="reveal-grid count-${spread.count}">${draw.cards.map((id,i)=>`<div class="reveal-item"><span class="eyebrow">${spread.positions[i]}</span><button class="reveal-card ${draw.revealed.includes(i)?'revealed':''}" data-action="reveal" data-index="${i}" aria-label="${draw.revealed.includes(i)?byId[id].name:`Revelar carta ${i+1}`}"><img src="${draw.revealed.includes(i)?byId[id].image:'/assets/card-back.webp'}" alt="${draw.revealed.includes(i)?byId[id].name:'Carta virada'}"></button><h3>${draw.revealed.includes(i)?byId[id].name:'Uma escuta espera por você'}</h3></div>`).join('')}</div><div class="center-actions">${draw.revealed.length===draw.cards.length?btn('Ler e guardar minha tiragem '+icon('arrow'),'finish-draw'):btn('Revelar todas','reveal-all','outline')}</div>`,'read');}
function readingPage(id){const r=state.readings.find(x=>x.id===id);if(!r)return notFound();const positions=r.spread==='daily'?['Sua carta de hoje']:allSpreads.find(s=>s.id===r.spread).positions;return shell(`<a href="#history" class="text-link back-link">${icon('back')} Minhas leituras</a>${heading(r.spread==='daily'?'CARTA DO DIA':'SUA LEITURA',r.question?esc(r.question):'O que esta leitura desperta em você?',dateLabel(r.date))}<div class="reading-saved">${icon('check')} ${r.remoteSessionId?'Leitura guardada na sua conta':'Preparando para salvar na sua conta'}</div>${Array.isArray(state.profile.answers.words)&&state.profile.answers.words.length?`<div class="personal-note">${icon('leaf')}<p>Na sua Primeira Escuta, você escolheu cultivar <strong>${state.profile.answers.words.map(esc).join(', ')}</strong>. Como estas cartas conversam com esta leitura?</p></div>`:''}<div class="reading-details">${r.cards.map((id,i)=>{const c=byId[id];const orientation=r.orientations?.[i]==='reversed'?'reversed':'upright';const reversed=orientation==='reversed';const displayedMeaning=reversed?c.reversed:(c.summary?.trim()||c.name);return `<article class="reading-detail"><div class="reading-image"><img class="${reversed?'is-reversed':''}" src="${c.image}" alt="${c.name}${reversed?' — carta invertida':''}"><button class="favorite icon-button ${state.favorites.includes(id)?'active':''}" data-action="favorite" data-value="${id}" aria-label="${state.favorites.includes(id)?'Remover dos favoritos':'Favoritar carta'}" aria-pressed="${state.favorites.includes(id)}">${icon('heart')}</button></div><div class="reading-text"><p class="eyebrow">${String(i+1).padStart(2,'0')} — ${positions[i]} · ${reversed?'INVERTIDA':'DIREITA'}</p><h2>${c.name}</h2><div class="keywords">${c.keywords.split(' · ').map(k=>`<span>${k}</span>`).join('')}</div><p>${displayedMeaning}</p><div class="reflection"><span class="eyebrow">PARA ESCUTAR EM VOCÊ</span><h3>${c.question}</h3></div><p class="practice">${icon('leaf')} ${c.practice}</p><a href="#card/${id}" class="text-link">Conhecer esta carta ${icon('arrow')}</a></div></article>`;}).join('')}</div><section class="note-panel"><p class="eyebrow">O QUE FICA DESTE ENCONTRO</p><h2>Uma palavra, uma descoberta, um sentir.</h2><form id="reading-note-form" data-id="${r.id}"><label class="sr-only" for="reading-note">Sua reflexão sobre a leitura</label><textarea id="reading-note" name="note" maxlength="20000" placeholder="Guarde aqui o que esta leitura despertou…">${esc(r.note||'')}</textarea><div class="form-footer"><span>Sua reflexão acompanha esta leitura.</span><button class="btn primary" type="submit">Guardar reflexão ${icon('check')}</button></div></form></section><div class="center-actions"><a class="btn outline" href="#journal/new?reading=${r.id}">${icon('book')} Continuar no diário</a><a href="#read" class="text-link">Uma nova tiragem ${icon('arrow')}</a></div><p class="quiet-note">As cartas convidam à reflexão. Suas escolhas continuam sendo suas.</p>`,'read');}
const originalReadingPageForCampaign=readingPage;
readingPage=function(id){const html=originalReadingPageForCampaign(id),reading=state.readings.find(item=>item.id===id);if(!campaignModeActive()||!reading||reading.campaignSlug!==campaignConfig.slug)return html;return html.replace(`href="#history" class="text-link back-link"`,`href="#campaign" class="text-link back-link"`).replace('Minhas leituras</a>','Voltar à Jornada 2027</a>').replace(`href="#journal/new?reading=${reading.id}"`,`href="#journal/new?reading=${reading.id}&campaign=${encodeURIComponent(reading.campaignSlug)}"`).replace(`<a href="#read" class="text-link">Uma nova tiragem ${icon('arrow')}</a>`,`<a href="#campaign" class="text-link">Voltar à Jornada ${icon('arrow')}</a>`);};
function libraryPage(){const groups=[...new Map(libraryCards.map(card=>[card.group,{id:card.group,label:card.groupName}])).values()];return shell(`${heading('UM UNIVERSO DE SÍMBOLOS','As cartas do Ori.',`${libraryCards.length} cartas para encontrar novas formas de olhar.`)}<div class="library-toolbar"><label class="search-field">${icon('search')}<input id="card-search" type="search" placeholder="Buscar uma carta ou palavra…" value="${esc(search)}" aria-label="Buscar cartas"></label><button class="btn outline ${favoriteOnly?'active':''}" data-action="filter-favorites" aria-pressed="${favoriteOnly}">${icon('heart')} Favoritas <span>${state.favorites.length}</span></button></div><div class="filter-tabs" role="group" aria-label="Filtrar cartas por grupo">${[['all','Todas'],...groups.map(group=>[group.id,group.label])].map(([id,label])=>`<button data-action="deck-filter" data-value="${id}" class="${deckFilter===id?'active':''}" aria-pressed="${deckFilter===id}">${label}</button>`).join('')}</div><div id="library-results">${libraryResults()}</div>`,'library');}
function libraryResults(){const q=search.normalize('NFD').replace(/\p{Diacritic}/gu,'').toLowerCase();const filtered=libraryCards.filter(c=>(deckFilter==='all'||c.group===deckFilter)&&(!favoriteOnly||state.favorites.includes(c.id))&&`${c.name} ${c.keywords} ${c.groupName}`.normalize('NFD').replace(/\p{Diacritic}/gu,'').toLowerCase().includes(q));return `<p class="result-count" role="status">${filtered.length} ${filtered.length===1?'carta':'cartas'}${favoriteOnly?' favoritas':''}</p>${filtered.length?`<div class="card-grid">${filtered.map(c=>`<a class="catalog-card" href="#card/${c.id}"><div class="catalog-image"><img src="${c.image}" alt="${c.name}" loading="lazy">${state.favorites.includes(c.id)?`<span class="catalog-heart">${icon('heart')}</span>`:''}</div><span class="eyebrow">${c.groupName}</span><h3>${c.name}</h3></a>`).join('')}</div>`:empty('Nenhuma carta por aqui.','Experimente outra palavra ou ajuste os filtros.','library')}`;}
function cardPage(id){const c=libraryCardById[id];if(!c)return notFound();return shell(`<a href="#library" class="text-link back-link">${icon('back')} Biblioteca</a><article class="card-full"><div class="full-card-art"><img src="${c.image}" alt="${c.name}"></div><div class="full-card-copy"><p class="eyebrow">${c.groupName} · ${c.cycle}</p><h1>${c.name}</h1><div class="keywords">${String(c.keywords||'').split(' · ').filter(Boolean).map(k=>`<span>${k}</span>`).join('')}</div><p class="serif-text">${c.text||''}</p>${c.question?`<div class="reflection"><span class="eyebrow">UMA PERGUNTA PARA VOCÊ</span><h2>${c.question}</h2></div>`:''}${c.practice?`<p class="practice">${icon('leaf')} ${c.practice}</p>`:''}<div class="stack-actions align-start">${btn(icon('heart')+' '+(state.favorites.includes(id)?'Carta favoritada':'Guardar nas favoritas'),'favorite','outline',`data-value="${id}" aria-pressed="${state.favorites.includes(id)}"`)}<a href="#journal/new?card=${id}" class="text-link">Escrever sobre esta carta ${icon('arrow')}</a></div></div></article>`,'library');}
const typeNames={reflexao:'Reflexão',sonho:'Sonho',intuicao:'Intuição',reading_note:'Reflexão da leitura',jornada:'Jornada'};
const userTypeNames={reflexao:'Reflexão',sonho:'Sonho',intuicao:'Intuição',reading_note:'Reflexão da leitura'};
const remoteDiaryTypes={reflexao:'reflection',sonho:'dream',intuicao:'intuition',reading_note:'reading_note',jornada:'journey_answer'};
const localDiaryTypes={reflection:'reflexao',dream:'sonho',intuition:'intuicao',reading_note:'reading_note',journey_answer:'jornada'};
function currentCampaignSlug(){return journeyQuestion?.campaign_slug||state.campaign.slug||null;}
function remoteDiaryPayload(entry){const reading=entry.reading?state.readings.find(item=>item.id===entry.reading):null;return {type:remoteDiaryTypes[entry.type]||'reflection',title:entry.title,body:entry.body,occurredAt:entry.date,sourceReadingId:reading?.remoteSessionId||entry.sourceReadingId||null,sourceQuestionId:entry.sourceQuestionId||null,campaignSlug:entry.campaignSlug||null};}
function remoteDiaryEntry(row){const localReading=state.readings.find(item=>item.remoteSessionId===row.source_reading_id);return {id:row.id,remoteId:row.id,remoteVersion:row.version||1,date:row.occurred_at,createdAt:row.created_at||row.occurred_at,updatedAt:row.updated_at||row.occurred_at,type:localDiaryTypes[row.type]||'reflexao',title:row.title,body:row.body,reading:localReading?.id||undefined,sourceReadingId:row.source_reading_id||undefined,sourceQuestionId:row.source_question_id||undefined,campaignSlug:row.campaign_slug||undefined};}
function linkDiaryEntriesToReadings(){for(const entry of state.entries){if(!entry.sourceReadingId||entry.reading)continue;const reading=state.readings.find(item=>item.remoteSessionId===entry.sourceReadingId);if(reading)entry.reading=reading.id;}for(const entry of state.entries){if(entry.type!=='reading_note'||!entry.reading)continue;const reading=state.readings.find(item=>item.id===entry.reading);if(reading){reading.note=entry.body||'';entry.date=reading.date;}}}
function mergeRemoteDiary(rows=[]){const existing=new Map(state.entries.filter(entry=>entry.remoteId).map(entry=>[entry.remoteId,entry]));const remote=rows.map(row=>({...existing.get(row.id),...remoteDiaryEntry(row)}));const remoteIds=new Set(rows.map(row=>row.id));const localOnly=state.entries.filter(entry=>!entry.remoteId||!remoteIds.has(entry.remoteId));state.entries=[...remote,...localOnly].sort((a,b)=>Date.parse(b.date)-Date.parse(a.date));linkDiaryEntriesToReadings();}
async function syncDiaryEntry(entry){if(!supabaseConfigured||!authSession)return false;try{const payload=remoteDiaryPayload(entry);const result=entry.remoteId?await updateDiaryEntry(entry.remoteId,{...payload,version:entry.remoteVersion||1}):await createDiaryEntry(payload);if(result.error)throw result.error;const row=firstRow(result.data);const local=state.entries.find(item=>item.id===entry.id);if(local&&row){local.remoteId=row.id;local.remoteVersion=row.version||1;local.date=row.occurred_at;commit();savePending();return true;}return false;}catch{toast("N\u00e3o foi poss\u00edvel sincronizar este registro com sua conta.");return false;}}
function readingNoteTitle(reading){const subject=reading.question?.trim()||(reading.spread==='daily'?'Carta do dia':reading.cards?.map(cardId=>byId[cardId]?.name).filter(Boolean).join(' · ')||'Minha leitura');return `Reflexão · ${subject}`.slice(0,120);}
function readingNoteEntry(reading){return state.entries.find(entry=>entry.type==='reading_note'&&((entry.reading===reading.id)||(reading.remoteSessionId&&entry.sourceReadingId===reading.remoteSessionId)));}
async function saveReadingNoteForm(form){const reading=state.readings.find(item=>item.id===form.dataset.id);if(!reading)return;const body=String(new FormData(form).get('note')||'').trim();const existing=readingNoteEntry(reading);if(!body){toast('Escreva sua reflexão antes de guardar.');return;}reading.note=body;const entry={...(existing||{}),id:existing?.id||uid(),type:'reading_note',title:readingNoteTitle(reading),body,date:reading.date||existing?.date||new Date().toISOString(),updatedAt:new Date().toISOString(),reading:reading.id,sourceReadingId:reading.remoteSessionId||existing?.sourceReadingId||null,campaignSlug:reading.campaignSlug||existing?.campaignSlug||null};if(existing)state.entries=state.entries.map(item=>item.id===existing.id?entry:item);else state.entries.unshift(entry);commit();savePending();await syncDiaryEntry(entry);toast('Sua reflexão foi guardada no Diário.');navigate('journal');}
async function removeRemoteDiaryEntry(entry){if(!supabaseConfigured||!authSession||!entry?.remoteId)return;try{const {error}=await deleteDiaryEntry(entry.remoteId);if(error)throw error;}catch{toast('O registro foi removido deste navegador, mas não foi possível removê-lo da conta.');}}
function journalPage(){const readings=uniqueReadings();return shell(`${heading('GUARDAR PARA SE RECONHECER','Seu diário.','Sonhos, intuições e palavras que merecem ficar.',`<a class="btn primary" href="#journal/new">${icon('plus')} Novo registro</a>`)}<div class="journal-summary"><span>${icon('book')} <b>${state.entries.length}</b> registros</span><span>${icon('cards')} <b>${readings.length}</b> leituras <a href="#history">Ver leituras ${icon('arrow')}</a></span></div><div class="library-toolbar"><label class="search-field">${icon('search')}<input type="search" id="journal-search" placeholder="Buscar nas suas palavras…" aria-label="Buscar no diário" value="${esc(journalSearch)}"></label></div><div class="filter-tabs" role="group" aria-label="Filtrar diário">${[['all','Todos'],...Object.entries(typeNames)].map(([id,name])=>`<button data-action="journal-filter" data-value="${id}" class="${journalFilter===id?'active':''}" aria-pressed="${journalFilter===id}">${name}</button>`).join('')}</div><div id="journal-results">${journalResults()}</div>`,'journal');}
function journalEntryLabel(entry){return entry.campaignSlug?`Jornada · ${typeNames[entry.type]||'Registro'}`:(typeNames[entry.type]||'Registro');}
function journalResults(){const entries=state.entries.filter(e=>{const matchesType=journalFilter==='all'||(journalFilter==='jornada'?(e.type==='jornada'||Boolean(e.campaignSlug)):e.type===journalFilter);return matchesType&&`${e.title} ${e.body}`.toLocaleLowerCase().includes(journalSearch.toLocaleLowerCase());});return entries.length?`<div class="journal-grid">${entries.map(e=>`<a class="entry-card" href="#journal/${e.id}"><div class="entry-meta"><span>${icon(e.type==='sonho'?'moon':e.type==='intuicao'?'spark':'book')} ${journalEntryLabel(e)}</span><time>${dateLabel(e.date,true)}</time></div><h2>${esc(e.title)}</h2><p>${esc(e.body.slice(0,180))}${e.body.length>180?'…':''}</p><span class="action-link">Voltar a estas palavras ${icon('arrow')}</span></a>`).join('')}</div>`:empty(state.entries.length?'Nenhum registro encontrado.':'Toda jornada tem uma primeira página.',state.entries.length?'Experimente outra busca ou tipo de registro.':'Um sonho ao acordar. Uma intuição no meio do dia. Um encontro com você.','journal/new',state.entries.length?'':'Escrever meu primeiro registro');}
function entryForm(id){let e=state.entries.find(e=>e.id===id);if(id!=='new'&&!e)return notFound();const query=new URLSearchParams(location.search.slice(1));if(!entryDraft||entryDraft.id!==id)entryDraft=e?{...e}:{id:'new',title:'',body:'',type:'reflexao',card:byId[query.get('card')]?query.get('card'):undefined,reading:state.readings.some(r=>r.id===query.get('reading'))?query.get('reading'):undefined};e=entryDraft;return shell(`<a href="#journal" class="text-link back-link">${icon('back')} Meu diário</a><div class="narrow-page">${heading('UM ESPAÇO SEM JULGAMENTO',id==='new'?'O que você quer guardar?':'Reencontre suas palavras.','Escreva do seu jeito. Este espaço é seu.')}<form id="entry-form" data-id="${id}"><label for="entry-type">Tipo de registro</label><select id="entry-type" name="type">${Object.entries(userTypeNames).map(([value,label])=>`<option value="${value}" ${e.type===value?'selected':''}>${label}</option>`).join('')}</select><label for="entry-title">Um título para este momento</label><input id="entry-title" name="title" maxlength="120" required placeholder="O que ficou em mim hoje…" value="${esc(e.title)}"><label for="entry-body">Suas palavras</label><textarea class="journal-editor" id="entry-body" name="body" maxlength="20000" required placeholder="Não é preciso encontrar as palavras certas. Apenas comece…">${esc(e.body)}</textarea>${e.card?`<div class="linked-card">${icon('cards')} Sobre ${byId[e.card].name}</div>`:''}${e.reading?'<div class="linked-card">'+icon('cards')+' Ligado à sua leitura</div>':''}<div class="form-footer"><span id="draft-status">Rascunho nesta sessão</span><button class="btn primary" type="submit">Guardar registro ${icon('check')}</button></div></form></div>`,'journal');}
function entryPage(id){const e=state.entries.find(e=>e.id===id);if(!e)return notFound();return shell(`<a href="#journal" class="text-link back-link">${icon('back')} Meu diário</a><article class="narrow-page entry-reading">${heading(`${typeNames[e.type]} · ${dateLabel(e.date)}`,esc(e.title))}<div class="entry-body">${esc(e.body)}</div>${e.card&&byId[e.card]?`<a class="linked-card" href="#card/${e.card}">${icon('cards')} ${byId[e.card].name} ${icon('arrow')}</a>`:''}${e.reading&&state.readings.some(r=>r.id===e.reading)?`<a class="linked-card" href="#reading/${e.reading}">${icon('cards')} Rever a leitura deste registro ${icon('arrow')}</a>`:''}<div class="entry-actions"><a class="btn outline" href="#journal/${id}/edit">${icon('edit')} Editar registro</a>${btn(icon('trash')+' Excluir','delete-entry','text danger',`data-value="${id}"`)}</div></article>`,'journal');}
function historyPage(){const readings=uniqueReadings();return shell(`${heading('OS PASSOS DA SUA JORNADA','Suas leituras.','Cada encontro pode ganhar novos sentidos com o tempo.')}<div class="history-list">${readings.length?readings.map(historyCard).join(''):empty('Seu primeiro encontro está por vir.','Uma carta pode ser o começo de uma boa conversa com você.','read','Fazer uma tiragem')}</div>`,'journal');}
function journeySources(){const entries=state.entries.filter(entry=>entry.remoteId&&entry.type!=='jornada'&&state.aiConsent.includeDiary&&(entry.type!=='sonho'||state.aiConsent.includeDreams)).map(entry=>({id:entry.remoteId,type:entry.type,title:entry.title,body:entry.body,date:entry.date,label:`${typeNames[entry.type]} · ${dateLabel(entry.date,true)}`}));const readings=state.readings.filter(reading=>reading.remoteSessionId&&state.aiConsent.includeReadings).map(reading=>({id:reading.remoteSessionId,type:'reading',title:reading.question||'Tiragem salva',body:reading.cards.map(cardId=>byId[cardId]?.name||cardId).join(' · '),date:reading.date,label:`Tiragem · ${dateLabel(reading.date,true)}`}));return [...entries,...readings].sort((a,b)=>Date.parse(b.date)-Date.parse(a.date));}
function journeyAnswer(answer){if(!answer)return '';const saved=Boolean(journeyQuestion?.savedEntryId);return `<section class="journey-answer"><p class="eyebrow">UM NOVO OLHAR</p><h2>${esc(answer.summary||'')}</h2>${answer.observations?.length?`<div class="journey-block"><p class="eyebrow">O QUE APARECEU</p>${answer.observations.map(item=>`<article><p>${esc(item.text)}</p></article>`).join('')}</div>`:''}${answer.hypotheses?.length?`<div class="journey-block"><p class="eyebrow">POSSIBILIDADES PARA OBSERVAR</p>${answer.hypotheses.map(item=>`<article><p>${esc(item.text)}</p><small>${esc(item.limitation)}</small></article>`).join('')}</div>`:''}${answer.changes?.length?`<div class="journey-block"><p class="eyebrow">MOVIMENTOS</p>${answer.changes.map(item=>`<p>${esc(item)}</p>`).join('')}</div>`:''}<div class="reflection"><span class="eyebrow">PARA CONTINUAR</span><h3>${esc(answer.reflection_question||'')}</h3></div><p class="practice">${icon('leaf')} ${esc(answer.practice||'')}</p>${answer.limitations?.length?`<p class="quiet-note">${answer.limitations.map(esc).join(' ')}</p>`:''}<div class="center-actions">${saved?'<span class="saved-label">✓ Guardada no Diário</span>':btn('Guardar no Diário '+icon('book'),'save-journey-answer','outline')}</div></section>`;}
function journeyAnswerText(q){const answer=q.answer||{};const lines=[`Pergunta: ${q.prompt||''}`,`Resumo: ${answer.summary||''}`];if(answer.observations?.length)lines.push(`O que apareceu:\n${answer.observations.map(item=>`- ${item.text}`).join('\n')}`);if(answer.hypotheses?.length)lines.push(`Possibilidades para observar:\n${answer.hypotheses.map(item=>`- ${item.text}${item.limitation?` (${item.limitation})`:''}`).join('\n')}`);if(answer.changes?.length)lines.push(`Movimentos:\n${answer.changes.map(item=>`- ${item}`).join('\n')}`);if(answer.reflection_question)lines.push(`Para continuar: ${answer.reflection_question}`);if(answer.practice)lines.push(`Prática: ${answer.practice}`);if(answer.limitations?.length)lines.push(`Limitações: ${answer.limitations.join(' ')}`);return lines.join('\n\n').slice(0,20000);}
function journeyAnswerTitle(q){const prompt=String(q.prompt||'').trim().replace(/\s+/g,' ');return `Jornada: ${prompt}`.slice(0,120);}
async function saveJourneyAnswer(q){if(!q||q.savedEntryId||journeyBusy)return;journeyBusy=true;render();try{const result=await createDiaryEntry({type:'journey_answer',title:journeyAnswerTitle(q),body:journeyAnswerText(q),occurredAt:q.completed_at||q.created_at,sourceQuestionId:q.id,campaignSlug:currentCampaignSlug()});if(result.error)throw result.error;const row=firstRow(result.data);if(!row)throw Error('journey_answer_not_saved');const entry=remoteDiaryEntry(row);state.entries=[entry,...state.entries.filter(item=>item.remoteId!==row.id)];commit();journeyQuestion={...q,savedEntryId:row.id};toast('Sua resposta foi guardada no Diário.');}catch(error){if(String(error?.code||'')==='23505'){await loadJourneyQuestion(q.id);toast('Esta resposta já está guardada no Diário.');return;}journeyBusy=false;toast('Não foi possível guardar esta resposta agora.');render();return;}journeyBusy=false;render();}
function journeyPage(id){if(!id&&authSession&&!campaignModeActive())return commercialJourneyLanding();if(!supabaseConfigured||!authSession)return shell(`${heading('JORNADA DO ORI','Entre para continuar.','Suas fontes precisam estar vinculadas à sua conta.')}<div class="center-actions"><a class="btn primary" href="#auth">Entrar ${icon('arrow')}</a></div>`,'journey');if(!billingStateLoaded)return shell(`${heading('JORNADA DO ORI','Conferindo seu acesso.','Um momento enquanto verificamos sua assinatura Ori+.')}<section class="journey-status"><span class="loading-orbit">✦</span></section>`,'journey');if(billingStateError)return shell(`${heading('JORNADA DO ORI','Não conseguimos verificar seu acesso.','Tente novamente para consultar sua assinatura Ori+.')}<div class="center-actions"><button class="btn primary" data-action="retry-journey-access">Verificar novamente ${icon('arrow')}</button></div>`,'journey');if(!hasActiveOriPlus()&&!id)return shell(`${heading('RECURSO ORI+','A Jornada é exclusiva para assinantes Ori+.','Esta área reúne suas perguntas e leituras sobre os registros que você escolheu.')}<section class="journey-empty journey-access-gate"><h2>Continue sua Jornada com o Ori+.</h2><p>Assine para acessar este espaço e relacionar suas tiragens e reflexões ao longo do tempo.</p>${oriPlusPanelForState()}<a class="text-link" href="#home">Voltar ao início ${icon('arrow')}</a></section>`,'journey');if(id&&journeyQuestion?.id===id){const q=journeyQuestion;if(q.status==='pending'||q.status==='processing')return shell(`${heading('JORNADA DO ORI','Um momento de escuta.','Sua pergunta está sendo preparada com cuidado.')}<section class="journey-status"><span class="loading-orbit">✦</span><p>${q.status==='processing'?'Estamos encontrando os fios da sua pergunta.':'Sua pergunta entrou na Jornada.'}</p><small>Você pode permanecer nesta tela ou voltar depois.</small></section>`,'journey');if(q.status==='needs_context')return shell(`${heading('JORNADA DO ORI','Ainda falta um pouco de contexto.','Escolha pelo menos um registro salvo para que esta pergunta possa continuar.')}<div class="center-actions"><a class="btn primary" href="#journey">Escolher fontes ${icon('arrow')}</a></div>`,'journey');if(q.status==='failed')return shell(`${heading('JORNADA DO ORI','Não foi possível concluir agora.','Sua pergunta e os registros escolhidos continuam guardados. Você pode tentar prepará-la novamente.')}<p class="auth-error" role="alert">Tente novamente em alguns instantes.</p><div class="center-actions">${q.prompt&&q.sourceIds?.length?`<button class="btn primary" data-action="retry-journey-question" ${journeyBusy?'disabled':''}>${journeyBusy?'Preparando…':'Tentar novamente '+icon('arrow')}</button>`:''}<a class="btn outline" href="#journey">Voltar à Jornada ${icon('arrow')}</a></div>`,'journey');return shell(`${heading('JORNADA DO ORI','O que esta pergunta desperta em você?',dateLabel(q.completed_at||q.created_at))}${journeyAnswer(q.answer)}<div class="center-actions"><a href="#journey" class="btn outline">Fazer outra pergunta ${icon('arrow')}</a></div>`,'journey');}const sources=journeySources();if(!state.aiConsent.granted)return shell(`${heading('JORNADA DO ORI','Um espaço para reconhecer recorrências.','A Jornada lê apenas as fontes que você autorizar.')}<section class="journey-empty"><h2>Escolha como deseja ser acompanhado.</h2><p>Ative a Jornada no seu Perfil para começar a fazer perguntas sobre seus registros.</p><a class="btn primary" href="#profile">Abrir preferências ${icon('arrow')}</a></section>`,'journey');return shell(`${heading('JORNADA DO ORI','Que pergunta está viva em você?','Escolha alguns registros para olhar com mais cuidado.')}<form id="journey-question-form" class="journey-form"><label for="journey-prompt">Sua pergunta</label><textarea id="journey-prompt" name="prompt" maxlength="1000" required placeholder="O que posso observar no que venho vivendo?">${esc(journeyPromptDraft)}</textarea><p class="field-help">A Jornada não prevê acontecimentos. Ela ajuda você a perceber o que já está aparecendo na sua história.</p><div class="journey-source-header"><div><p class="eyebrow">FONTES DA SUA JORNADA</p><h2>O que você quer aproximar?</h2></div><span>${sources.length}/4</span></div>${sources.length?`<div class="journey-sources">${sources.slice(0,20).map(source=>`<label class="journey-source"><input type="checkbox" name="source" value="${esc(source.id)}"><span><strong>${esc(source.title)}</strong><small>${esc(source.label)}${source.type==='reading'?`<br>${esc(source.body)}`:''}</small></span></label>`).join('')}</div>`:`<div class="journey-empty"><p>Você ainda não tem registros sincronizados elegíveis.</p><a class="text-link" href="#journal/new">Criar um registro ${icon('arrow')}</a></div>`}<p id="journey-form-error" class="auth-error" role="alert">${esc(journeyError)}</p><button class="btn primary wide" type="submit" ${sources.length?'':'disabled'}>${journeyBusy?'Preparando…':'Começar esta escuta '+icon('arrow')}</button></form>`,'journey');}
async function loadJourneyQuestion(id){if(!id)return;try{const {data,error}=await getJourneyQuestion(id);if(error)throw error;journeyQuestion=data;journeyError='';journeyBusy=false;render();if(data?.status==='pending'||data?.status==='processing'){clearTimeout(journeyPollTimer);journeyPollTimer=setTimeout(()=>loadJourneyQuestion(id),3000);}}catch(error){journeyBusy=false;journeyError=String(error?.message||'Não foi possível consultar a Jornada.');render();}}
function campaignPage(){const phase=campaignPhase(campaignConfig);const joined=Boolean(internalCampaignPreview()||campaignParticipant||state.campaign.slug===campaignConfig.slug);const phaseCopy={draft:{eyebrow:'EM PREPARAÇÃO',title:'Sua Jornada 2027 está sendo preparada.',body:'Em breve, este espaço vai acompanhar sua passagem de ciclo com cartas, registros e uma intenção para o novo ano.'},prelaunch:{eyebrow:'A JORNADA SE APROXIMA',title:'Seu 2027 começa antes da virada.',body:'A entrada será liberada em 20/12. O Tarot Ori original continua disponível enquanto isso.'},activation:{eyebrow:'SUA JORNADA 2027',title:'Comece pelo que está presente agora.',body:'Uma carta, uma pausa e algumas palavras para acompanhar os dias que antecedem a virada.'},analysis:{eyebrow:'SUA JORNADA 2027',title:'O que este ciclo deixou em você?',body:'A leitura da sua Jornada será construída a partir do que você escolheu guardar.'},retention:{eyebrow:'SUA JORNADA 2027',title:'Continue observando o que se move.',body:'Sua intenção continua disponível enquanto você acompanha os primeiros dias do novo ciclo.'},ended:{eyebrow:'JORNADA ARQUIVADA',title:'O encontro continua no seu histórico.',body:'A experiência especial foi encerrada, mas tudo o que você guardou continua acessível no Diário e nas suas leituras.'}}[phase]||{eyebrow:'TAROT ORI',title:'Uma jornada para olhar com mais cuidado.',body:'Este espaço pertence ao Tarot Ori.'};let action='';if(phase==='ended')action='<a class="btn outline" href="#journal">Revisitar meu Diário '+icon('arrow')+'</a>';else if(!supabaseConfigured||!authSession)action='<a class="btn primary" href="#auth">Entrar para começar '+icon('arrow')+'</a>';else if(joined)action='<a class="btn primary" href="#campaign/moment">Abrir Carta do Dia '+icon('arrow')+'</a>';else if(['activation','analysis','retention'].includes(phase))action=`<form id="campaign-join-form" class="campaign-join-form"><label for="campaign-intention">O que você deseja levar para esses dias? <small>(opcional)</small></label><textarea id="campaign-intention" name="intention" maxlength="500" placeholder="Uma palavra, uma frase ou apenas uma sensação."></textarea><button class="btn primary" type="submit" ${campaignBusy?'disabled':''}>${campaignBusy?'Entrando…':'Entrar na Jornada '+icon('arrow')}</button></form>`;else action='<p class="quiet-note">A entrada será aberta quando a campanha começar.</p>';return shell(`<section class="campaign-entry"><img class="campaign-orbit" src="/capture-assets/logo.png" alt="Tarot Ori"><p class="eyebrow">${phaseCopy.eyebrow}</p><h1>${phaseCopy.title}</h1><p class="campaign-lede">${phaseCopy.body}</p><div class="campaign-steps"><span><b>01</b> perceber o agora</span><span><b>02</b> fechar o ciclo</span><span><b>03</b> escolher uma direção</span></div><div class="center-actions">${action}</div><a class="text-link campaign-back" href="#campaign">Voltar &agrave; Jornada ${icon('arrow')}</a></section>`,'campaign');}
function campaignMomentPage(){if(!supabaseConfigured||!authSession)return shell(`${heading('JORNADA 2027','Entre para continuar.','Sua Carta do Dia ficará vinculada à sua Jornada.')}<div class="center-actions"><a class="btn primary" href="/login">Entrar ${icon('arrow')}</a></div>`,'campaign');return shell(`${heading('CARTA DO DIA','Sua carta está chegando.','Estamos preparando sua Carta do Dia.')}<section class="journey-status"><span class="loading-orbit">✦</span><p>Um instante de escuta.</p></section><a class="text-link campaign-back" href="#campaign">Voltar à Jornada 2027 ${icon('arrow')}</a>`,'campaign');}
function profilePage(){return shell(`${heading('CUIDAR DO SEU CAMINHO','Seu espaço.','Um lugar para se reconhecer e cuidar das suas palavras.')}<div class="profile-grid"><section class="settings-panel"><p class="eyebrow">COMO CHAMAMOS VOCÊ</p><form id="profile-form"><label for="profile-name">Seu nome</label><input id="profile-name" name="name" maxlength="50" autocomplete="given-name" value="${esc(state.profile.name)}" placeholder="Como você gostaria de ser chamada(o)?"><button class="btn primary" type="submit">Salvar nome</button></form><hr><h2>Sua Primeira Escuta</h2><p>${state.profile.listened?'Você pode voltar às suas respostas sempre que desejar.':'Suas respostas podem esperar pelo seu tempo.'}</p>${Array.isArray(state.profile.answers.words)&&state.profile.answers.words.length?`<div class="keywords">${state.profile.answers.words.map(w=>`<span>${esc(w)}</span>`).join('')}</div>`:''}${state.profile.answers.intention?`<blockquote>${esc(state.profile.answers.intention)}</blockquote>`:''}<a href="#listen" class="text-link">${state.profile.listened?'Revisitar minhas respostas':'Começar minha escuta'} ${icon('arrow')}</a></section><section class="settings-panel"><p class="eyebrow">SUAS PALAVRAS, SEU CUIDADO</p><h2>Seu caminho continua com você</h2><p>Reencontre suas leituras e palavras quando quiser voltar a este espaço.</p><hr><h3>Conta</h3><p class="account-status">${icon('check')} Você está conectado à sua conta.</p><div class="stack-actions align-start">${btn('Sair da conta','logout','outline')}</div><hr><h3>Excluir conta</h3><p>Essa ação remove imediatamente sua conta e os dados associados ao Tarot Ori. Não pode ser desfeita.</p>${btn('Excluir minha conta e meus dados','delete-account','text danger')}</section></div><div class="center-actions"><a href="#splash" class="text-link">Rever a apresentação do Tarot Ori ${icon('arrow')}</a></div><section class="about-strip"><span>${icon('spark')} O Tarot Ori é um espaço de reflexão e autoconhecimento.</span><a href="#about" class="text-link">Conheça nossa essência ${icon('arrow')}</a></section>`,'profile');}
function aboutPage(){return shell(`<a href="#home" class="text-link back-link">${icon('back')} Início</a><article class="narrow-page about-page">${heading('NOSSA ESSÊNCIA','O protagonista é o Ori.')}<p class="serif-text">“O Tarot Ori não pergunta o que o futuro reserva. Ele pergunta o que o seu Ori já sabe.”</p><h2>Um espaço para sua própria sabedoria</h2><p>As cartas oferecem imagens e perguntas para reflexão, alinhamento e autoconhecimento. Elas não preveem o futuro nem decidem por você.</p><h2>Raízes e respeito</h2><p>Inspirado na cosmologia afro-brasileira, com base principal no Candomblé, o Tarot Ori reconhece as forças ancestrais que atravessam a jornada do Ori. As cartas usam títulos simbólicos, sem nomes de orixás.</p><p>É uma ferramenta complementar de reflexão, não um instrumento litúrgico. Não substitui jogo de búzios, Ifá, consultas espirituais ou práticas de terreiro.</p><h2>Uma jornada que pertence a você</h2><p>Não há resposta certa na Primeira Escuta. Você pode pular perguntas, revisitar suas palavras e fazer suas escolhas no seu tempo.</p><h2>Seus registros</h2><p>Quando você entra na conta, seus registros principais são sincronizados com segurança para poderem acompanhar sua jornada em outros aparelhos. Em Seu espaço, você pode exportar seus dados da conta ou excluir sua conta.</p></article>`,'profile');}
function empty(title,body,to,label=''){return `<div class="empty-state">${icon('leaf')}<h2>${title}</h2><p>${body}</p>${label?`<a class="btn outline" href="#${to}">${label} ${icon('arrow')}</a>`:''}</div>`;}
function notFound(){return shell(empty('Este caminho não foi encontrado.','Você pode voltar ao início e continuar sua jornada.','home','Voltar ao início'));}
function render(){if(supabaseConfigured&&!authReady){app.innerHTML='<main class="auth-resolving" role="status" aria-label="Verificando sua sessão"><img src="/capture-assets/logo.png" alt="Tarot Ori"><span class="loading-orbit" aria-hidden="true">✦</span></main>';return;}const requested=currentPathRoute().split('?')[0];if(supabaseConfigured&&authReady&&!authSession&&!isLoginEntry()&&(requested==='campaign'||requested.startsWith('campaign/')||internalCampaignPreview())){window.location.replace('/login');return;}const r=route();const parts=r.split('?')[0].split('/');let html;if(parts[0]==='splash')html=splash();else if(parts[0]==='welcome')html=welcome();else if(parts[0]==='auth')html=authPage();else if(parts[0]==='listen')html=listening();else if(parts[0]==='home')html=home();else if(parts[0]==='read')html=readPage();else if(parts[0]==='draw')html=drawPage();else if(parts[0]==='reading')html=readingPage(parts[1]);else if(parts[0]==='library')html=libraryPage();else if(parts[0]==='card')html=cardPage(parts[1]);else if(parts[0]==='journal')html=parts[1]==='new'||parts[2]==='edit'?entryForm(parts[1]):parts[1]?entryPage(parts[1]):journalPage();else if(parts[0]==='history')html=historyPage();else if(parts[0]==='campaign')html=parts[1]==='moment'?campaignMomentPage():parts[1]==='closing'?campaignClosingPage():parts[1]==='readings'?campaignReadingsPage():parts[1]==='report'?campaignReportPage():parts[1]==='intention'?campaignIntentionPage():campaignPage();else if(parts[0]==='profile')html=profilePage();else if(parts[0]==='about')html=aboutPage();else html=notFound();app.innerHTML=html;document.title=`Tarot Ori — ${parts[0]==='campaign'&&parts[1]==='intention'?'Minha intenção':({'home':'Início','journal':'Diário','library':'Biblioteca','read':'Tiragens','profile':'Seu espaço','auth':'Entrar','campaign':'Jornada 2027'})[parts[0]]||'Sua jornada'}`;}
let accountSyncQueue=Promise.resolve(),accountSyncFailureNotified=false;
async function hydrateAccount(){if(!supabaseConfigured||!authSession)return;try{const account=await fetchAccount();if(account.profile)state.profile.name=account.profile.display_name||'';const firstListening=account.firstListening,remoteAnswers=firstListening?.answers&&typeof firstListening.answers==='object'?firstListening.answers:{};state.profile.answers={...remoteAnswers,...(firstListening?.intention?{intention:firstListening.intention}:{})};state.profile.listened=firstListening?.status==='completed';state.onboarded=['skipped','completed'].includes(firstListening?.status);if(account.aiConsent){const scope=account.aiConsent.scope&&typeof account.aiConsent.scope==='object'?account.aiConsent.scope:{};state.aiConsent={granted:Boolean(account.aiConsent.granted_at&&!account.aiConsent.revoked_at),includeDiary:scope.include_diary!==false,includeDreams:Boolean(scope.include_dreams),includeReadings:scope.include_readings!==false};}const participant=await getCampaignParticipant(campaignConfig.slug);if(!participant.error&&participant.data?.status==='active'){campaignParticipant=participant.data;state.campaign={slug:participant.data.campaign_slug,joinedAt:participant.data.joined_at};}else if(!participant.error){campaignParticipant=null;state.campaign={slug:null,joinedAt:null};if(campaignModeActive())await ensureCampaignEnrollment();}mergeRemoteDiary(account.diary||[]);listenAnswers={...state.profile.answers};commit();accountSyncFailureNotified=false;}catch{if(!accountSyncFailureNotified){toast('Não foi possível atualizar seus dados agora. Confira a conexão e tente novamente.');accountSyncFailureNotified=true;}}}
async function hydrateCampaignConfig(){if(!supabaseConfigured)return;const preview=internalCampaignPreview();if(preview)campaignConfig=normalizeCampaignConfig({slug:INTERNAL_CAMPAIGN_PREVIEW_SLUG,status:'active',starts_at:'2026-11-20T00:00:00-03:00',analysis_at:'2026-12-01T00:00:00-03:00',closing_at:'2026-12-30T00:00:00-03:00',ends_at:'2027-02-01T23:59:59-03:00'});try{const {data,error}=await fetchCampaignConfig(campaignConfigSlug());if(error)throw error;if(data)campaignConfig=normalizeCampaignConfig(data);else if(preview)console.warn('[Tarot Ori] Configuração da campanha interna não encontrada; usando configuração local de prévia.');}catch(error){if(preview)console.warn('[Tarot Ori] Não foi possível carregar a configuração da campanha interna; usando configuração local de prévia.',{code:error?.code,message:error?.message,details:error?.details,hint:error?.hint});}finally{campaignReady=true;render();}}
function syncProfileName(name){if(!supabaseConfigured||!authSession)return;void saveProfile(name).then(({error})=>{if(error)throw error;accountSyncFailureNotified=false;}).catch(()=>{if(!accountSyncFailureNotified){toast('Não foi possível salvar seu nome na conta.');accountSyncFailureNotified=true;}});}
function syncFirstListening(status='not_started'){if(!supabaseConfigured||!authSession)return;const payload={status,answers:{...listenAnswers},intention:listenAnswers.intention||''};accountSyncQueue=accountSyncQueue.then(()=>saveFirstListening(payload).then(({error})=>{if(error)throw error;accountSyncFailureNotified=false;}).catch(()=>{if(!accountSyncFailureNotified){toast('Não foi possível sincronizar sua Primeira Escuta agora.');accountSyncFailureNotified=true;}}));return accountSyncQueue;}
function saveListening(status='not_started'){if(listenStep===6)listenAnswers.intention=document.querySelector('#intention')?.value||'';state.profile.answers={...listenAnswers};commit();syncFirstListening(status);}
app.addEventListener('click',event=>{const button=event.target.closest('[data-action="listen-skip"]');if(!button||!isLoginEntry()||!authSession)return;event.preventDefault();event.stopImmediatePropagation();saveListening('skipped');state.onboarded=true;commit();listenStep=-2;navigate('campaign');},true);
function nextQuestion(skip=false){saveListening();if(listenStep===6){state.profile.listened=true;commit();syncFirstListening('completed');listenStep=7;}else listenStep++;render();window.scrollTo(0,0);}
async function saveDraw(){if(!draw)return;if(draw.saved){navigate('reading/'+draw.saved);return;}if(draw.serverSessionId&&supabaseConfigured&&authSession){readingBusy=true;readingError='';render();try{const {data,error}=await setReadingSaved(draw.serverSessionId,true);if(error)throw error;if(!firstRow(data)?.is_saved)throw Error('reading_not_completed');}catch(error){readingBusy=false;readingError=readableReadingError(error);render();return;}readingBusy=false;}const r={id:uid(),date:draw.date||new Date().toISOString(),spread:draw.spread,question:draw.question||'',cards:[...draw.cards],orientations:Array.isArray(draw.orientations)?[...draw.orientations]:draw.cards.map(()=>'upright'),note:'',remoteSessionId:draw.serverSessionId||null,campaignSlug:draw.campaignSlug||null};state.readings.unshift(r);commit();draw.saved=r.id;savePending();navigate('reading/'+r.id);}
function daily(){if(!supabaseConfigured||!authSession){navigate('auth');return;}const key=localDate();const existing=state.readings.find(reading=>reading.spread==='daily'&&(reading.localDay===key||localDate(new Date(reading.date))===key));if(existing){navigate('reading/'+existing.id);return;}draw={spread:'daily',question:'',cards:null,orientations:[],revealed:[],date:new Date().toISOString(),serverPending:true};savePending();navigate('draw');void startServerReading();}
function confirmDialog(title,body,onConfirm,label='Confirmar'){const previous=document.activeElement;const dialog=document.createElement('dialog');dialog.innerHTML=`<form method="dialog"><p class="eyebrow">SEU ESPAÇO</p><h2>${title}</h2><p>${body}</p><div class="dialog-actions"><button class="btn outline" value="cancel" autofocus>Cancelar</button><button class="btn primary" value="confirm">${label}</button></div></form>`;document.body.append(dialog);dialog.addEventListener('close',()=>{if(dialog.returnValue==='confirm')onConfirm();dialog.remove();previous?.focus();});dialog.showModal();}
async function requestAuthCode(email){if(authCooldownUntil>Date.now()){authError='Aguarde alguns segundos antes de solicitar outro código para este e-mail.';render();return;}authCooldownUntil=Date.now()+3500;window.setTimeout(()=>{if(authCooldownUntil<=Date.now())render();},3600);authBusy=true;authError='';authEmail=email;render();try{const {error}=await sendAccessCode(email);if(error)throw error;authStage='code';authBusy=false;render();}catch(error){authBusy=false;authError=readableAuthError(error);render();}}
async function confirmAuthCode(token){authBusy=true;authError='';render();try{const {data,error}=await verifyAccessCode(authEmail,token);if(error)throw error;authSession=data.session;await hydrateAccount();authBusy=false;authStage='email';listenStep=-2;navigate(afterLoginRoute());}catch(error){authBusy=false;authError=readableAuthError(error);render();}}
async function logoutAccount(){authBusy=true;authError='';render();try{const {error}=await signOut();if(error)throw error;authSession=null;campaignReport=null;campaignReports=[];campaignReportAccess=null;campaignReportLoaded=false;campaignReportsUserId=null;authReady=true;authBusy=false;authStage='email';authEmail='';authError='';listenStep=-2;window.location.assign('/login');}catch(error){authBusy=false;authError=readableAuthError(error);render();}}
async function deleteAccount(){
  if(!supabaseConfigured||!authSession){toast('Entre na sua conta para excluir seus dados.');return;}
  authBusy=true;authError='';render();
  try{
    const {error}=await requestAccountDeletion();
    if(error)throw error;
    await signOut();
    try{localStorage.removeItem(STORAGE_KEY);sessionStorage.removeItem('ori-pending');}catch{}
    state=freshState();draw=null;entryDraft=null;listenAnswers={};listenStep=-2;
    authSession=null;authReady=true;authBusy=false;authStage='email';authEmail='';authError='';
    navigate('splash');
    toast('Sua conta entrou na fila de exclusão imediata.');
  }catch(error){
    authBusy=false;
    toast(String(error?.message||'').includes('function')?'A exclusão ainda não está disponível no banco. Execute a migration da Fase 1.':'Não foi possível iniciar a exclusão agora. Tente novamente.');
    render();
  }
}
async function downloadAccountExport(){
  if(!supabaseConfigured||!authSession){
    toast('Entre na sua conta para exportar os dados salvos.');
    return;
  }
  authBusy=true;render();
  try{
    const {data,error}=await exportAccountData();
    if(error)throw error;
    download(JSON.stringify(data,null,2),`tarot-ori-conta-${localDate()}.json`);
    toast('Exportação completa da conta baixada.');
  }catch{
    toast('Não foi possível exportar os dados da conta agora.');
  }finally{authBusy=false;render();}
}
app.addEventListener('click',e=>{const b=e.target.closest('[data-action]');if(!b)return;const action=b.dataset.action,value=b.dataset.value,index=Number(b.dataset.index);if(action==='splash-enter'){navigate('welcome');}else if(action==='intro-next'){if(intro<2){intro++;render();}else{listenStep=-2;navigate('listen');}}else if(action==='intro-dot'){intro=index;render();}else if(action==='intro-skip'){listenStep=-2;navigate('listen');}else if(action==='listen-start'){listenStep=-1;render();}else if(action==='listen-next'||action==='question-skip')nextQuestion(action==='question-skip');else if(action==='listen-back'){saveListening();listenStep=Math.max(-1,listenStep-1);render();}else if(action==='listen-skip'){saveListening('skipped');listenStep=7;render();}else if(action==='answer'){const q=questions[listenStep],answer=q.options[index];if(q.multi){const values=Array.isArray(listenAnswers[q.key])?[...listenAnswers[q.key]]:[];if(values.includes(answer))listenAnswers[q.key]=values.filter(v=>v!==answer);else if(values.length<3)listenAnswers[q.key]=[...values,answer];else{toast('Escolha até três palavras. Você pode desmarcar uma para trocar.');return;}}else listenAnswers[q.key]=answer;saveListening();render();}else if(action==='daily')daily();else if(action==='mood'){state.checkins[localDate()]=value;commit();if(supabaseConfigured&&authSession)void syncPersonalStateRemote();render();toast('Seu momento foi guardado.');}else if(action==='choose-spread'){draw={spread:value,question:'',cards:null,orientations:[],revealed:[]};savePending();navigate('draw');}else if(action==='reveal'){if(!draw.revealed.includes(index)){draw.revealed.push(index);savePending();render();}}else if(action==='reveal-all'){draw.revealed=draw.cards.map((_,i)=>i);savePending();render();}else if(action==='finish-draw')saveDraw();else if(action==='favorite'){state.favorites=state.favorites.includes(value)?state.favorites.filter(id=>id!==value):[...state.favorites,value];commit();if(supabaseConfigured&&authSession)void syncPersonalStateRemote();render();toast(state.favorites.includes(value)?'Carta guardada nas favoritas.':'Carta removida das favoritas.');}else if(action==='deck-filter'){deckFilter=value;render();}else if(action==='filter-favorites'){favoriteOnly=!favoriteOnly;render();}else if(action==='journal-filter'){journalFilter=value;render();}else if(action==='delete-entry')confirmDialog('Excluir este registro?','Estas palavras serão apagadas deste navegador. Essa ação não pode ser desfeita.',()=>{state.entries=state.entries.filter(x=>x.id!==value);commit();navigate('journal');},'Excluir registro');else if(action==='export')download(JSON.stringify(state,null,2));else if(action==='export-raw'){try{download(localStorage.getItem(STORAGE_KEY)||'{}','ori-dados-originais.json');}catch{toast('Não foi possível acessar os dados originais.');}}else if(action==='reset')confirmDialog('Apagar sua jornada neste aparelho?','Todos os registros, leituras e preferências serão apagados. Exporte uma cópia antes, se quiser guardá-los.',()=>{try{localStorage.removeItem(STORAGE_KEY);state=freshState();draw=null;entryDraft=null;listenAnswers={};listenStep=-2;intro=0;savePending();commit();navigate('welcome');}catch{toast('Não foi possível apagar os dados neste navegador.');}},'Apagar meus dados');});
app.addEventListener('input',e=>{if(e.target.id==='card-search'){search=e.target.value;document.querySelector('#library-results').innerHTML=libraryResults();}if(e.target.id==='journal-search'){journalSearch=e.target.value;document.querySelector('#journal-results').innerHTML=journalResults();}if(e.target.closest('#entry-form')&&entryDraft){const form=e.target.closest('form');const data=new FormData(form);Object.assign(entryDraft,{title:String(data.get('title')),body:String(data.get('body')),type:String(data.get('type'))});savePending();}if(e.target.id==='intention')listenAnswers.intention=e.target.value;if(e.target.id==='reading-question'&&draw){draw.question=e.target.value;savePending();}});
app.addEventListener('submit',e=>{e.preventDefault();const f=e.target,data=new FormData(f);if(f.id==='name-form'){state.profile.name=String(data.get('name')||'').trim();state.onboarded=true;commit();navigate(afterFirstListeningRoute());}else if(f.id==='profile-form'){state.profile.name=String(data.get('name')||'').trim();const saved=commit();render();if(saved)toast('Seu nome foi atualizado.');}else if(f.id==='draw-form'){draw.question=String(data.get('question')||'').trim();const deck=mvpCards;draw.cards=drawCards(deck,allSpreads.find(s=>s.id===draw.spread).count).map(c=>c.id);draw.orientations=drawOrientations(draw.cards.length);draw.revealed=[];savePending();render();window.scrollTo(0,0);}else if(f.id==='entry-form'){const title=String(data.get('title')||'').trim(),body=String(data.get('body')||'').trim();if(!title||!body){toast('Escreva um título e algumas palavras para guardar.');return;}const id=f.dataset.id==='new'?uid():f.dataset.id;const previous=state.entries.find(x=>x.id===id);const entry={...entryDraft,id,title,body,type:String(data.get('type')),date:previous?.date||new Date().toISOString(),updatedAt:new Date().toISOString(),campaignSlug:entryDraft.campaignSlug||null};if(previous)state.entries=state.entries.map(x=>x.id===id?entry:x);else state.entries.unshift(entry);const saved=commit();entryDraft=null;savePending();navigate('journal');if(saved)toast('Suas palavras foram guardadas.');}else if(f.id==='reading-note-form'){const r=state.readings.find(r=>r.id===f.dataset.id);r.note=String(data.get('note')||'').trim();if(commit())toast('Sua reflexão foi guardada.');navigate('journal');}});
function download(content,name=`tarot-ori-${localDate()}.json`){const url=URL.createObjectURL(new Blob([content],{type:'application/json'}));const a=document.createElement('a');a.href=url;a.download=name;document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),30000);}
app.addEventListener('change',async e=>{if(e.target.id!=='import-file')return;const file=e.target.files[0];if(!file)return;try{if(file.size>10_000_000)throw Error('A cópia precisa ter menos de 10 MB.');const imported=validateState(JSON.parse(await file.text()),new Set(cards.map(c=>c.id)));confirmDialog('Restaurar esta jornada?',`Esta cópia tem ${imported.entries.length} registros e ${imported.readings.length} leituras. Ela substituirá os dados atuais deste navegador.`,()=>{state=imported;listenAnswers={...state.profile.answers};const saved=commit();render();if(saved)toast('Sua jornada foi restaurada.');},'Restaurar cópia');}catch(error){toast(error.message||'Não foi possível importar esta cópia.');}e.target.value='';});
window.addEventListener('popstate',()=>{if(route()==='listen'){listenAnswers={...state.profile.answers};listenStep=-2;}render();window.scrollTo(0,0);document.querySelector('#main')?.focus({preventScroll:true});});
window.addEventListener('beforeunload',e=>{if(entryDraft?.body&&(route().includes('/edit')||route().startsWith('journal/new'))){e.preventDefault();e.returnValue='';}});
function campaignClosingQuestion(includeIntention=true){const intention=includeIntention?String(campaignParticipant?.intention||'').trim():'';return 'Fechamento de 2026: o que esta travessia me convida a reconhecer, deixar, aprender e cultivar na passagem para 2027?'+(intention?' Minha intenção para 2027: '+intention:'');}
function campaignClosingPage(){
  const intention=String(campaignParticipant?.intention||'').trim();
  const existing=state.readings.find(item=>item.campaignSlug===campaignConfig.slug&&item.spread==='ori-journey');
  const positions=['Onde estou','O que preciso deixar','O que preciso aprender','O que precisa nascer','O que me fortalece','Meu próximo passo','O sentido deste caminho'];
  return shell(`<div class="narrow-page">
    <a class="text-link back-link" href="#campaign">${icon('back')} Voltar à Jornada 2027</a>
    ${heading('ENCERRAMENTO DO ANO · 30 E 31/12','O que você leva deste encontro com 2026?','Uma tiragem de sete cartas do Oráculo Ori para olhar o caminho que você percorreu e o que deseja cultivar no novo ano.')}
    <section class="journey-answer">
      <p>Cada carta ocupa uma posição da leitura. Com a sua autorização, o Ori também considera a intenção que você escreveu para 2027. A leitura não prevê o futuro: ela ajuda você a refletir sobre o que viveu.</p>
      <ol>${positions.map(position=>`<li>${esc(position)}</li>`).join('')}</ol>
      ${intention?`<div class="reflection-box"><p class="eyebrow">SUA INTENÇÃO PARA 2027</p><p>${esc(intention)}</p></div><label class="consent-option"><input type="checkbox" id="closing-include-intention" checked><span>Considerar minha intenção nesta leitura.</span></label>`:`<p>Você pode fazer a tiragem mesmo sem ter registrado uma intenção.</p><a class="text-link" href="#campaign/intention">Registrar minha intenção ${icon('arrow')}</a>`}
      <div class="center-actions">${existing?`<a class="btn primary" href="#reading/${esc(existing.id)}">Revisitar meu encerramento ${icon('arrow')}</a>`:btn('Começar meu encerramento '+icon('arrow'),'campaign-closing')}</div>
      <p class="quiet-note">Sua tiragem ficará no histórico de leituras. As reflexões que você guardar também aparecem no Diário.</p>
    </section>
    ${internalCampaignPreview()==='closing'?`<p class="quiet-note">Prévia interna dos dias 30 e 31. A tiragem usa o ambiente interno da Trinca.</p>`:''}
  </div>`,'campaign');
}
function campaignReportOutput(report){const output=report?.output||{};return `<section class="journey-answer campaign-report"><p class="eyebrow">UM NOVO OLHAR SOBRE O SEU CICLO</p><div class="campaign-report-summary">${esc(output.summary||'')}</div>${output.themes?.length?`<div class="journey-block"><p class="eyebrow">O QUE SE ENTRELAÇA</p>${output.themes.map(theme=>`<article><h3>${esc(theme.title||'')}</h3><p>${esc(theme.text||'')}</p></article>`).join('')}</div>`:''}${output.movements?.length?`<div class="journey-block"><p class="eyebrow">MOVIMENTOS</p>${output.movements.map(item=>`<p>${esc(item)}</p>`).join('')}</div>`:''}${output.questions?.length?`<div class="journey-block"><p class="eyebrow">PARA CONTINUAR</p>${output.questions.map(item=>`<p>${esc(item)}</p>`).join('')}</div>`:''}<p class="practice">${icon('leaf')} ${esc(output.practice||'')}</p>${output.limitations?.length?`<p class="quiet-note">${output.limitations.map(esc).join(' ')}</p>`:''}</section>`;}
function campaignReportReadiness(){
  const joinedAt=campaignParticipant?.joined_at||state.campaign.joinedAt;
  const joinedDay=joinedAt?localDate(new Date(joinedAt)):'';
  const lateJoin=joinedDay>='2026-12-29';
  const readings=state.readings.filter(item=>item.remoteSessionId&&item.campaignSlug===campaignConfig.slug);
  const eligibleReadings=internalCampaignPreview()==='analysis'?readings:readings.filter(item=>item.spread==='daily');
  const cardCount=state.aiConsent.includeReadings?eligibleReadings.reduce((sum,item)=>sum+(Array.isArray(item.cards)?item.cards.length:0),0):0;
  const today=localDate();
  const hasTodayCard=state.aiConsent.includeReadings&&readings.some(item=>item.spread==='daily'&&(item.localDay||localDate(new Date(item.date)))===today);
  const newestPolicyReport=campaignReports.find(item=>item.report_type==='campaign'&&item.prompt_version==='journey-report-campaign-v4');
  const cooldownUntil=newestPolicyReport?.status==='completed'?Date.parse(newestPolicyReport.created_at)+72*60*60*1000:0;
  const hasNewRecord=!newestPolicyReport||state.readings.some(item=>item.remoteSessionId&&item.campaignSlug===campaignConfig.slug&&Date.parse(item.createdAt||item.date)>Date.parse(newestPolicyReport.created_at))||state.entries.some(item=>item.remoteId&&item.campaignSlug===campaignConfig.slug&&Date.parse(item.createdAt||item.updatedAt||item.date)>Date.parse(newestPolicyReport.created_at));
  const enoughCards=cardCount>=3||(lateJoin&&hasTodayCard);
  return {joinedDay,lateJoin,cardCount,hasTodayCard,newestPolicyReport,cooldownUntil,hasNewRecord,ready:campaignPhase(campaignConfig)!=='ended'&&enoughCards&&(!newestPolicyReport||newestPolicyReport.status==='failed'||(Date.now()>=cooldownUntil&&hasNewRecord))};
}
function campaignReadingsPage(){
  const readiness=campaignReportReadiness();
  const selected=campaignReport?.prompt_version==='journey-report-campaign-v4'?campaignReport:campaignReports.find(item=>item.prompt_version==='journey-report-campaign-v4')||null;
  const completed=selected?.status==='completed'?selected:null;
  const failed=selected?.status==='failed';
  const pending=campaignReports.some(item=>['pending','processing'].includes(item.status))||campaignReportBusy||campaignReportIsPending();
  const progress=readiness.lateJoin?Number(readiness.hasTodayCard):Math.min(3,readiness.cardCount);
  const required=readiness.lateJoin?1:3;
  const joined=Boolean(internalCampaignPreview()||campaignParticipant||state.campaign.slug===campaignConfig.slug);
  let description='Guarde uma Carta do Dia por dia. Depois de três cartas salvas — em geral, ao longo de três dias — sua primeira leitura da Jornada fica disponível.';
  if(readiness.lateJoin)description=readiness.hasTodayCard?'Sua Carta do Dia de hoje já foi guardada. Você pode abrir a leitura da Jornada.':'Como você entrou a partir de 29/12, basta guardar a Carta do Dia de hoje para abrir a leitura da Jornada.';
  const status=pending?'Sua leitura está sendo preparada.':readiness.ready?'Sua leitura da Jornada está disponível.':completed&&Date.now()<readiness.cooldownUntil?`Uma nova leitura estará disponível em ${esc(dateLabel(new Date(readiness.cooldownUntil)))}.`:completed&&!readiness.hasNewRecord?'Guarde uma nova carta ou reflexão para preparar outra leitura.':readiness.lateJoin&&!readiness.hasTodayCard?'Falta guardar a Carta do Dia de hoje.':`Você guardou ${progress} de ${required} ${required===1?'carta':'cartas'} para liberar a primeira leitura.`;
  let action='';
  if(!supabaseConfigured||!authSession)action='<a class="btn primary" href="#auth">Entrar para continuar '+icon('arrow')+'</a>';
  else if(!joined)action='<a class="btn primary" href="#campaign">Conhecer a Jornada '+icon('arrow')+'</a>';
  else if(!state.aiConsent.granted)action='<a class="btn primary" href="#profile">Revisar minhas preferências '+icon('arrow')+'</a>';
  else if(pending)action='';
  else if(readiness.ready)action=`<button class="btn primary" data-action="request-campaign-report" ${campaignReportBusy?'disabled':''}>${campaignReportBusy?'Preparando sua leitura…':failed?'Tentar novamente '+icon('arrow'):completed?'Gerar nova leitura '+icon('arrow'):'Gerar minha leitura '+icon('arrow')}</button>`;
  else action='<a class="btn primary" href="#campaign/moment">Tirar Carta do Dia '+icon('arrow')+'</a>';
  const meter=`<div class="campaign-reading-progress-label"><span>Cartas guardadas</span><strong>${progress} de ${required}</strong></div><div class="campaign-reading-progress" role="progressbar" aria-label="Progresso para liberar a leitura da Jornada" aria-valuemin="0" aria-valuemax="${required}" aria-valuenow="${progress}"><span style="width:${Math.round(progress/required*100)}%"></span></div>`;
  const note=readiness.lateJoin?'As cartas dos dias anteriores não são sorteadas retroativamente. Para gerar outra leitura depois da primeira, aguarde 72 horas e guarde algo novo.':'As cartas ficam no seu Diário. Para gerar outra leitura depois da primeira, aguarde 72 horas e guarde algo novo.';
  const report=completed?`<section class="campaign-reading-result"><p class="eyebrow">SUA LEITURA · ${esc(dateLabel(completed.created_at||new Date(),true))}</p>${campaignReportOutput(completed)}</section>`:'';
  return shell(`${heading('TIRAGENS DA JORNADA',completed?'Sua leitura da Jornada.':'Uma leitura que se forma no seu tempo.',completed?'As cartas e reflexões que você guardou, reunidas em uma leitura.':'Suas Cartas do Dia se acumulam aqui até formar uma leitura do caminho que você está vivendo.')}<section class="campaign-reading-card"><p class="eyebrow">${completed?'SEU PERCURSO':'SUA PRIMEIRA LEITURA'}</p><h2>${completed?'O que este ciclo deixou em você?':readiness.lateJoin?'Uma carta para começar.':'Três cartas para abrir sua leitura.'}</h2>${completed?'':`<p>${description}</p>`}${meter}<div class="campaign-reading-status">${pending?'<span class="loading-orbit">✦</span>':''}<span>${status}</span></div>${action?`<div class="center-actions">${action}</div>`:''}${completed||selected?.status==='failed'?`<p class="quiet-note">${note}</p>`:''}</section>${report}${campaignReportHistoryMarkup()}`,'campaign/readings');
}
function campaignReportHistoryMarkup(){const items=campaignReports.filter(item=>item.status==='completed'&&item.prompt_version==='journey-report-campaign-v4');if(items.length<2)return '';return `<section class="campaign-report-history"><p class="eyebrow">LEITURAS ANTERIORES</p><div>${items.map((item,index)=>`<button type="button" class="${campaignReport?.id===item.id?'active':''}" data-action="campaign-report-select" data-id="${esc(item.id)}"><span>${index===0?'Mais recente':'Leitura'} · ${esc(dateLabel(item.created_at,true))}</span><span>${esc(item.output?.summary||'Ver leitura')}</span></button>`).join('')}</div></section>`;}
function campaignReportPage(){
  const phase=campaignPhase(campaignConfig);
  if(!supabaseConfigured||!authSession)return shell(`${heading('SUA JORNADA 2027','Entre para continuar.','A leitura fica vinculada aos seus registros.')}<div class="center-actions"><a class="btn primary" href="#auth">Entrar ${icon('arrow')}</a></div>`,'campaign/readings');
  if(!campaignParticipant&&!state.campaign.slug&&!campaignReports.some(item=>item.status==='completed'&&item.prompt_version==='journey-report-campaign-v4'))return shell(`${heading('SUA JORNADA 2027','Entre na campanha primeiro.','A leitura é construída a partir do que você escolheu guardar.')}<div class="center-actions"><a class="btn primary" href="#campaign">Conhecer a Jornada ${icon('arrow')}</a></div>`,'campaign/readings');
  if(!state.aiConsent.granted&&!campaignReports.some(item=>item.status==='completed'&&item.prompt_version==='journey-report-campaign-v4'))return shell(`${heading('SUA JORNADA 2027','A leitura depende da sua autorização.','Você escolhe quais registros podem fazer parte da leitura.')}<div class="center-actions"><a class="btn primary" href="#profile">Revisar minhas preferências ${icon('arrow')}</a></div>`,'campaign/readings');
  const readiness=campaignReportReadiness(),latest=campaignReports.find(item=>item.prompt_version==='journey-report-campaign-v4'),selected=campaignReport?.prompt_version==='journey-report-campaign-v4'?campaignReport:latest;
  const pending=campaignReportIsPending()||(latest&&['pending','processing'].includes(latest.status));
  let gate='';
  if(!readiness.ready){
    if(phase==='ended')gate='A campanha foi encerrada. As leituras geradas durante a Jornada continuam no seu histórico.';
    else if(readiness.newestPolicyReport?.status==='completed'&&Date.now()<readiness.cooldownUntil)gate=`A próxima leitura poderá ser solicitada em ${esc(dateLabel(new Date(readiness.cooldownUntil)))}.`;
    else if(readiness.newestPolicyReport?.status==='completed'&&!readiness.hasNewRecord)gate='Guarde uma nova carta ou reflexão desde a última leitura para continuar.';
    else if(!state.aiConsent.includeReadings)gate='Ative “Incluir tiragens salvas” nas preferências da Jornada para liberar a leitura das cartas.';
    else if(readiness.lateJoin&&!readiness.hasTodayCard)gate='Para começar sua leitura, tire a Carta do Dia de hoje.';
    else gate=`Guarde ${Math.max(0,3-readiness.cardCount)} ${3-readiness.cardCount===1?'carta':'cartas'} da campanha para liberar a primeira leitura.`;
  }
  let main='';
  if(pending||campaignReportBusy)main=`${heading('SUA JORNADA 2027','Sua leitura está sendo preparada.','Estamos organizando os registros que você escolheu guardar.')}<section class="journey-status"><span class="loading-orbit">✦</span><p>Um momento de escuta.</p><small>Você pode voltar depois; a leitura continuará disponível.</small></section>`;
  else if(selected?.status==='completed')main=`${heading('SUA JORNADA 2027','O que este ciclo deixou em você?',dateLabel(selected.created_at||new Date()))}${campaignReportOutput(selected)}${readiness.ready?'<div class="center-actions"><button class="btn primary" data-action="request-campaign-report">Gerar nova leitura '+icon('arrow')+'</button></div>':`<p class="campaign-analysis-gate">${gate}</p>`}<div class="stack-actions campaign-report-actions"><a class="text-link" href="#campaign">Voltar à Jornada ${icon('arrow')}</a><a class="btn outline" href="#journal">Meu Diário ${icon('arrow')}</a></div>`;
  else if(selected?.status==='failed')main=`${heading('SUA JORNADA 2027','Não foi possível concluir agora.','Seus registros continuam guardados.')}${readiness.ready?'<div class="center-actions"><button class="btn primary" data-action="request-campaign-report">Tentar novamente '+icon('arrow')+'</button></div>':`<p class="campaign-analysis-gate">${gate}</p>`}`;
  else main=`${heading('SUA JORNADA 2027','Uma leitura no seu tempo.','A leitura reúne suas cartas e os registros da campanha que você escolheu guardar.')}<p class="campaign-analysis-gate">${readiness.ready?'':gate}</p><div class="center-actions">${readiness.ready?'<button class="btn primary" data-action="request-campaign-report">Gerar minha leitura '+icon('arrow')+'</button>':''}</div><p class="quiet-note">A primeira leitura abre após três cartas. Se você entrar a partir de 29/12, basta tirar a Carta do Dia atual. Para gerar outra, aguarde 72 horas e guarde algo novo.</p>`;
  const hasOriPlus=hasActiveOriPlus();
  if(phase==='retention'&&!hasOriPlus)main=main.replace(/<button class="btn primary" data-action="request-campaign-report">[\s\S]*?<\/button>/g,'<p class="campaign-analysis-gate">A leitura da Jornada agora faz parte da oferta oficial do Ori+.</p><a class="btn primary" href="#profile">Conhecer o Ori+ '+icon('arrow')+'</a>');
  const previewTestAction=internalCampaignPreview()==='analysis'&&readiness.cardCount<3?`<section class="campaign-preview-controls"><p><strong>Teste interno da Trinca:</strong> crie uma tiragem real de três cartas, salva no Supabase e vinculada apenas à campanha de prévia. Depois de guardar, você poderá gerar sua leitura.</p><div class="center-actions"><button class="btn outline" data-action="campaign-preview-create-analysis-source" ${campaignBusy?'disabled':''}>Criar tiragem de teste (3 cartas)</button></div></section>`:'';
  return shell(`${main}${previewTestAction}${campaignReportHistoryMarkup()}`,'campaign/readings');
}
function campaignReportIsPending(){return Boolean(campaignReportAccess&&['pending','processing'].includes(campaignReportAccess.status));}
function scheduleCampaignReportPoll(delay=4000){clearTimeout(campaignReportPollTimer);campaignReportPollTimer=setTimeout(async()=>{const userId=authSession?.user?.id;await waitForVisiblePage();if(!userId||authSession?.user?.id!==userId)return;campaignReportLoaded=false;void loadCampaignReport();},delay);}
async function loadCampaignReport(){
  if(campaignReportBusy||campaignReportLoaded||!authSession||!campaignConfig.slug)return;
  if(document.hidden){scheduleCampaignReportPoll();return;}
  const userId=authSession.user?.id;
  if(campaignReportsUserId!==userId){campaignReports=[];campaignReport=null;campaignReportAccess=null;campaignReportsUserId=userId;}
  campaignReportBusy=true;
  try{
    const pending=campaignReports.filter(item=>['pending','processing'].includes(item.status));
    let reload=!pending.length;
    if(pending.length){
      const statuses=await Promise.all(pending.map(item=>getJourneyReportStatus(item.id)));
      if(statuses.some(result=>result.error||!result.data))throw Error('report_status_unavailable');
      if(authSession?.user?.id!==userId)return;
      reload=statuses.some(result=>!['pending','processing'].includes(result.data.status));
      if(!reload){for(const result of statuses){const item=campaignReports.find(report=>report.id===result.data.id);if(item)item.status=result.data.status;}}
    }
    if(reload){
      const {data,error}=await getCampaignJourneyReports(campaignConfig.slug);
      if(error)throw error;
      if(authSession?.user?.id!==userId)return;
      campaignReports=data||[];
    }
    const requested=campaignReportAccess?.report_id?campaignReports.find(item=>item.id===campaignReportAccess.report_id):null;
    if(requested){campaignReportAccess={...campaignReportAccess,status:requested.status};campaignReport=requested;}
    else campaignReport=campaignReport?campaignReports.find(item=>item.id===campaignReport.id)||campaignReports[0]||null:campaignReports[0]||null;
    campaignReportLoaded=true;
  }catch{campaignReportLoaded=true;}
  finally{
    campaignReportBusy=false;render();
    if(campaignReportIsPending()||campaignReports.some(item=>['pending','processing'].includes(item.status)))scheduleCampaignReportPoll(4000);
  }
}

async function requestCampaignReport(){if(campaignReportBusy)return;campaignReportBusy=true;campaignReportLoaded=false;campaignReportAccess={status:'pending',report_id:null};navigate('campaign/report');try{const {data,error}=await requestJourneyReport('campaign',campaignConfig.slug);if(error)throw error;const row=firstRow(data);if(!row)throw Error('report_not_created');campaignReportAccess=row;if(row.report_id){const {data:reports,error:reportsError}=await getCampaignJourneyReports(campaignConfig.slug);if(reportsError)throw reportsError;campaignReports=reports||[];const requested=campaignReports.find(item=>item.id===row.report_id);if(requested){campaignReportAccess={...row,status:requested.status};campaignReport=requested;}}campaignReportLoaded=true;}catch(error){campaignReportAccess=null;console.error('[Tarot Ori] Falha ao solicitar leitura da campanha.',{code:error?.code,message:error?.message});navigate('campaign/readings');toast('Não foi possível iniciar a leitura agora. Tente novamente em instantes.');}finally{campaignReportBusy=false;render();if(campaignReportIsPending()||campaignReports.some(item=>['pending','processing'].includes(item.status)))scheduleCampaignReportPoll(1500);}}app.addEventListener('click',event=>{const button=event.target.closest('[data-action="campaign-report-select"]');if(!button)return;event.preventDefault();campaignReport=campaignReports.find(item=>item.id===button.dataset.id)||campaignReport;render();});
app.addEventListener('click',e=>{const button=e.target.closest('[data-action="request-campaign-report"]');if(!button)return;e.preventDefault();void requestCampaignReport();});
app.addEventListener('click',e=>{const button=e.target.closest('[data-action="campaign-preview-create-analysis-source"]');if(!button||internalCampaignPreview()!=='analysis'||!supabaseConfigured||!authSession)return;e.preventDefault();e.stopImmediatePropagation();if(!campaignParticipant||campaignParticipant.campaign_slug!==campaignConfig.slug){toast('Entre primeiro na campanha de prévia da Trinca.');return;}if(draw?.serverSessionId&&!draw.saved){navigate('draw');return;}draw={spread:'past-present-path',question:'O que meu percurso neste ciclo pode me ajudar a reconhecer?',cards:null,orientations:[],revealed:[],serverPending:true,campaignSlug:campaignConfig.slug};savePending();navigate('draw');void startServerReading();});
const originalDrawPage=drawPage;drawPage=function(){const spread=draw&&allSpreads.find(item=>item.id===draw.spread);if(draw&&!draw.serverSessionId&&!draw.serverPending&&spread?.sequential&&Array.isArray(draw.cards))return sequentialDrawPage(spread);return originalDrawPage();};
const originalRender=render;render=function(){const current=route();const parts=current.split('?')[0].split('/');if(parts[0]==='journey'){if(!parts[1]&&authSession&&campaignModeActive()&&!internalCampaignPreview())void resumeTodaysJourneyQuestion();if(parts[1]&&!journeyQuestion&& !journeyBusy){journeyBusy=true;void loadJourneyQuestion(parts[1]);}if(parts[1]&&!journeyQuestion)return app.innerHTML=shell(`${heading('JORNADA DO ORI','Abrindo sua pergunta.','Um momento de escuta.') }<section class="journey-status"><span class="loading-orbit">✦</span><p>Recuperando sua Jornada.</p></section>`,'journey');app.innerHTML=journeyPage(parts[1]);document.title='Tarot Ori — Jornada';return;}return originalRender();};
app.addEventListener('submit',async e=>{if(e.target.id!=='journey-question-form')return;e.preventDefault();e.stopImmediatePropagation();const form=e.target;const prompt=String(new FormData(form).get('prompt')||'').trim();const sourceIds=[...form.querySelectorAll('input[name="source"]:checked')].map(input=>input.value);if(sourceIds.length<1){toast('Escolha pelo menos um registro para continuar.');return;}if(sourceIds.length>4){toast('Escolha até quatro registros.');return;}journeyPromptDraft=prompt;journeyBusy=true;journeyError='';render();try{const {data,error}=await admitJourneyQuestion(prompt,sourceIds,crypto.randomUUID());if(error)throw error;const row=firstRow(data);if(!row?.question_id)throw Error('question_not_created');journeyPromptDraft='';journeyQuestion={id:row.question_id,status:row.status,prompt,answer:null,created_at:new Date().toISOString()};journeyBusy=false;navigate(`journey/${row.question_id}`);void loadJourneyQuestion(row.question_id);}catch(error){journeyBusy=false;console.error('[Tarot Ori] Falha ao iniciar pergunta da Jornada.',{code:error?.code,message:error?.message,details:error?.details,hint:error?.hint});if(error?.code==='P0006'||String(error?.message||'').includes('quota_reserved')){try{const reservationResult=await getLatestJourneyQuotaReservation(journeyLocalDay());const questionId=reservationResult?.data?.question_id;if(!reservationResult?.error&&questionId&&['reserved','consumed'].includes(reservationResult.data.status)){const existingResult=await getJourneyQuestion(questionId);if(!existingResult?.error&&existingResult?.data){journeyQuestion=existingResult.data;journeyPromptDraft='';journeyError='';navigate(`journey/${questionId}`);if(['pending','processing'].includes(existingResult.data.status))void loadJourneyQuestion(questionId);return;}}}catch(resumeError){console.error('[Tarot Ori] Não foi possível retomar a pergunta já reservada.',resumeError);}}journeyError=readableJourneyAdmissionError(error);toast(journeyError);render();}},true);
app.addEventListener('submit',async e=>{if(e.target.id!=='campaign-join-form')return;e.preventDefault();e.stopImmediatePropagation();const intention=String(new FormData(e.target).get('intention')||'').trim();campaignBusy=true;render();try{const {data,error}=await joinCampaign(campaignConfig.slug,intention);if(error)throw error;const row=firstRow(data);if(!row?.campaign_slug)throw Error('campaign_join_failed');campaignParticipant=row;state.campaign={slug:row.campaign_slug,joinedAt:row.joined_at};commit();if(intention){const saved=await createDiaryEntry({type:'reflexao',title:'Minha intenção para 2027',body:intention,occurredAt:row.joined_at,campaignSlug:row.campaign_slug});if(saved.error)toast('Você entrou na Jornada, mas a intenção ainda não foi para o Diário.');}campaignBusy=false;toast('Você entrou na Jornada 2027.');navigate('campaign/moment');}catch(error){campaignBusy=false;console.error('[Tarot Ori] Falha ao entrar na Jornada.',{slug:campaignConfig.slug,code:error?.code,message:error?.message,details:error?.details,hint:error?.hint});const message=String(error?.message||error?.details||error?.code||'');const previewError=internalCampaignPreview()?`Falha na prévia${error?.code?` (${error.code})`:''}: ${message||'erro sem detalhes'}`.slice(0,180):'';toast(previewError|| (message.includes('campaign_entry_closed')?'As inscrições para a Jornada se encerraram em 31/12. Conheça o Ori+ no Perfil.':message.includes('not_active')?'A Jornada ainda não está aberta.':message.includes('outside_window')?'A entrada nesta Jornada está fora do período configurado.':message.includes('campaign_not_found')?'A campanha de prévia não está cadastrada no Supabase.':'Não foi possível entrar na Jornada agora.'));render();}},true);
app.addEventListener('click',e=>{const b=e.target.closest('[data-action="save-journey-answer"]');if(!b)return;e.preventDefault();e.stopImmediatePropagation();void saveJourneyAnswer(journeyQuestion);},true);
let aiConsentBusy=false;
function addAiConsentPanel(){const grid=document.querySelector('.profile-grid');if(!grid||document.querySelector('#ai-consent-panel'))return;const consent=state.aiConsent;const panel=document.createElement('section');panel.id='ai-consent-panel';panel.className='settings-panel';panel.innerHTML=`<p class="eyebrow">JORNADA DO ORI</p><h2>Como suas fontes podem ser usadas</h2><p>A Jornada reconhece recorrências nas suas tiragens e registros para devolver um novo olhar sobre o seu caminho. Ela não prevê acontecimentos, diagnostica ou substitui sua autonomia.</p><form id="ai-consent-form"><label class="consent-option"><input type="checkbox" name="granted" ${consent.granted?'checked':''} ${aiConsentBusy?'disabled':''}><span><strong>Permitir a leitura da minha Jornada</strong><small>Você pode retirar esta autorização quando quiser.</small></span></label><label class="consent-option"><input type="checkbox" name="includeDiary" ${consent.includeDiary?'checked':''} ${aiConsentBusy?'disabled':''}><span><strong>Usar reflexões e intuições</strong><small>Registros autorais elegíveis do seu Diário.</small></span></label><label class="consent-option"><input type="checkbox" name="includeDreams" ${consent.includeDreams?'checked':''} ${aiConsentBusy?'disabled':''}><span><strong>Incluir sonhos</strong><small>Sonhos só entram com esta autorização específica.</small></span></label><label class="consent-option"><input type="checkbox" name="includeReadings" ${consent.includeReadings?'checked':''} ${aiConsentBusy?'disabled':''}><span><strong>Incluir tiragens salvas</strong><small>Apenas leituras que você escolheu guardar.</small></span></label><button class="btn outline" type="submit" ${aiConsentBusy?'disabled':''}>${aiConsentBusy?'Salvando…':'Salvar preferências da Jornada'}</button></form><p class="local-note">Essas preferências definem quais partes da sua jornada podem ser consideradas nas próximas leituras. Retirar a autorização impede novas leituras.</p>`;grid.append(panel);}
const aiConsentObserver=new MutationObserver(addAiConsentPanel);aiConsentObserver.observe(app,{childList:true});
app.addEventListener('submit',async e=>{if(e.target.id!=='ai-consent-form')return;e.preventDefault();const form=e.target;const next={granted:form.elements.granted.checked,includeDiary:form.elements.includeDiary.checked,includeDreams:form.elements.includeDreams.checked,includeReadings:form.elements.includeReadings.checked};const previous={...state.aiConsent};aiConsentBusy=true;render();try{if(supabaseConfigured&&authSession){const {error}=await saveJourneyConsent(next);if(error)throw error;}state.aiConsent=next;commit();toast(next.granted?'Preferências da Jornada salvas.':'Autorização da Jornada retirada.');}catch{state.aiConsent=previous;toast('Não foi possível salvar suas preferências da Jornada agora.');}finally{aiConsentBusy=false;render();}},true);

let accountDiarySyncRunning=false;
async function syncLocalDiaryEntries(){
  if(accountDiarySyncRunning||!supabaseConfigured||!authSession)return false;
  accountDiarySyncRunning=true;
  let complete=true;
  try{
    const pending=state.entries.filter(entry=>!entry.remoteId);
    for(const entry of pending){await syncDiaryEntry(entry);if(!state.entries.find(item=>item.id===entry.id)?.remoteId)complete=false;}
  }finally{
    accountDiarySyncRunning=false;
  }
  return complete;
}
function clearMigratedLegacyCache(readingsComplete,diaryComplete){
  if(!supabaseConfigured||!authSession||legacyCacheUnreadable||!legacyRemoteHydrated||!readingsComplete||!diaryComplete)return;
  if(state.readings.some(reading=>!reading.remoteSessionId)||state.entries.some(entry=>!entry.remoteId))return;
  try{localStorage.removeItem(STORAGE_KEY);}catch{return;}
  legacyCacheUnreadable=false;
}
const originalHydrateAccount=hydrateAccount;
hydrateAccount=async function(){
  const hadLegacyReadings=state.readings.some(item=>!item.remoteSessionId);
  await originalHydrateAccount();
  const diaryComplete=await syncLocalDiaryEntries();
  clearMigratedLegacyCache(!hadLegacyReadings||!state.readings.some(reading=>!reading.remoteSessionId),diaryComplete);
};
const originalStartServerReading=startServerReading;
startServerReading=async function(){
  if(draw?.serverPending&&!draw?.serverSessionId)draw.serverPending=false;
  return originalStartServerReading();
};
let journeyCampaignSlug=null;
const originalJourneySources=journeySources;
journeySources=function(){
  const sources=originalJourneySources();
  if(!journeyCampaignSlug)return sources;
  const campaignEntries=new Set(state.entries.filter(entry=>entry.remoteId&&entry.campaignSlug===journeyCampaignSlug).map(entry=>entry.remoteId));
  const campaignReadings=new Set(state.readings.filter(reading=>reading.remoteSessionId&&reading.campaignSlug===journeyCampaignSlug).map(reading=>reading.remoteSessionId));
  return sources.filter(source=>source.type==='reading'?campaignReadings.has(source.id):campaignEntries.has(source.id));
};
const originalCampaignPage=campaignPage;
campaignPage=function(){
  const html=originalCampaignPage();
  const phase=campaignPhase(campaignConfig);
  if(campaignParticipant&&['analysis','retention'].includes(phase)){
    const actions=html.replace('href="#campaign/moment">Abrir Carta do Momento','href="#campaign/closing">Tiragem de Fechamento</a><a class="btn outline" href="#journey?campaign='+encodeURIComponent(campaignConfig.slug)+'">Abrir leitura da Jornada');
    const intentionForm=campaignIntentionFormMarkup();
    return actions.replace('<a class="text-link campaign-back"',intentionForm+'<a class="text-link campaign-back"');
  }
  return html;
};
const campaignPageTextSafe=campaignPage;
campaignPage=function(){
  return campaignPageTextSafe()
    .replace(/an\u00c3\u00a1lise/g,'an\u00e1lise')
    .replace(/inten\u00c3\u00a7\u00c3\u00a3o/g,'inten\u00e7\u00e3o')
    .replace(/voc\u00c3\u00aa/g,'voc\u00ea')
    .replace(/Guardando\u00e2\u0080\u00a6/g,'Guardando...')
    .replace(/href="#journey\?campaign=[^"]+"/,'href="#campaign/report"');
};
const campaignPageWithSafeText=campaignPage;
campaignPage=function(){
  const html=campaignPageWithSafeText();
  const phase=campaignPhase(campaignConfig);
  if(!campaignParticipant||!['activation','analysis','retention'].includes(phase))return html;
  const slug=encodeURIComponent(campaignConfig.slug);
  const campaignReadings=state.readings.filter(reading=>reading.campaignSlug===campaignConfig.slug);
  const campaignEntries=state.entries.filter(entry=>entry.campaignSlug===campaignConfig.slug);
  const distinctDays=new Set([...campaignReadings,...campaignEntries].map(item=>localDate(new Date(item.date))));
  const elapsed=Math.floor((Date.now()-Date.parse(campaignConfig.startsAt))/86400000)+1;
  const day=Math.max(1,Math.min(7,Number.isFinite(elapsed)?elapsed:1));
  const progress=`<section class="campaign-progress"><div><p class="eyebrow">SEU ACOMPANHAMENTO</p><h2>Dia ${day} de 7</h2><p>${distinctDays.size} dia${distinctDays.size===1?'':'s'} guardado${distinctDays.size===1?'':'s'} nesta jornada.</p></div><span class="campaign-progress-ring" aria-label="${day} de 7 dias">${day}/7</span></section>`;
  const tools=`<div class="campaign-tools"><a class="btn outline" href="#campaign/moment">Carta do dia ${icon('sun')}</a><a class="btn outline" href="#journal/new?campaign=${slug}">Guardar uma reflexão ${icon('book')}</a></div>`;
  return html.replace('<a class="text-link campaign-back"',progress+tools+'<a class="text-link campaign-back"');
};
const originalEntryForm=entryForm;
entryForm=function(id){
  const query=new URLSearchParams(location.search.slice(1));
  const campaignSlug=query.get('campaign');
  if(id==='new'&&campaignSlug){if(!entryDraft||entryDraft.id!==id)entryDraft={id:'new',title:'',body:'',type:'reflexao',campaignSlug};else entryDraft.campaignSlug=campaignSlug;}
  const html=originalEntryForm(id);
  if(!campaignModeActive())return html;
  return html.replace(/<a class="text-link back-link campaign-return" href="#campaign">[\s\S]*?<\/a>/,'').replace(/<a href="#journal" class="text-link back-link">[\s\S]*?<\/a>/,`<a href="#journal" class="text-link back-link">${icon('back')} Voltar ao Diário</a>`);
};
app.addEventListener('click',e=>{
  const button=e.target.closest('[data-action="campaign-closing"]');
  if(!button)return;
  e.preventDefault();e.stopImmediatePropagation();
  if(!supabaseConfigured||!authSession||campaignPhase(campaignConfig)!=='closing'||readingBusy)return;
  const includeIntention=document.querySelector('#closing-include-intention')?.checked!==false;
  draw={spread:'ori-journey',question:campaignClosingQuestion(includeIntention),cards:null,revealed:[],serverPending:true,campaignSlug:campaignConfig.slug,campaignClosing:true,includeIntention};
  navigate('draw');void startServerReading();
},true);
app.addEventListener('submit',async e=>{
  if(e.target.id!=='campaign-intention-form')return;
  e.preventDefault();
  e.stopImmediatePropagation();
  const intention=String(new FormData(e.target).get('intention')||'').trim();
  if(!intention){toast('Escreva sua intenção antes de guardar.');return;}
  const title='Minha inten\u00e7\u00e3o para 2027';
  campaignBusy=true;
  render();
  try{
    const {data,error}=await joinCampaign(campaignConfigSlug(),intention);
    if(error)throw error;
    const row=firstRow(data);
    if(!row?.campaign_slug)throw Error('campaign_intention_failed');
    campaignParticipant=row;
    state.campaign={slug:row.campaign_slug,joinedAt:row.joined_at};
    commit();
    const existing=state.entries.find(entry=>entry.campaignSlug===row.campaign_slug&&entry.title===title);
    const payload={type:remoteDiaryTypes.reflexao,title,body:intention,occurredAt:new Date().toISOString(),campaignSlug:row.campaign_slug};
    const saved=existing?.remoteId
      ?await updateDiaryEntry(existing.remoteId,{...payload,version:existing.remoteVersion||1})
      :await createDiaryEntry(payload);
    if(saved.error)throw saved.error;
    const savedRow=firstRow(saved.data);
    if(!savedRow)throw Error('campaign_intention_diary_not_confirmed');
    state.entries=[remoteDiaryEntry(savedRow),...state.entries.filter(entry=>entry.id!==existing?.id&&entry.remoteId!==savedRow.id)];
    linkDiaryEntriesToReadings();
    commit();
    campaignBusy=false;
    toast('Sua inten\u00e7\u00e3o foi guardada.');
    navigate('campaign');
  }catch(error){
    campaignBusy=false;
    console.error('[Tarot Ori] Failed to save campaign intention to diary.',{code:error?.code,message:error?.message,details:error?.details,hint:error?.hint});
    toast('N\u00e3o foi poss\u00edvel guardar sua inten\u00e7\u00e3o agora.');
    render();
  }
},true);
function billingResultPage(status){
  const purchase=new URLSearchParams(location.search).get('purchase');
  if(purchase&&/^[0-9a-f-]{36}$/i.test(purchase))return unitPurchaseResultPage(purchase,status);
  const subscriptionOrder=new URLSearchParams(location.search).get('subscription');
  if(status==='success')void startBillingConfirmation(subscriptionOrder);
  if(status==='success'&&hasActiveOriPlus()&&(!subscriptionOrder||billingState?.checkoutOrder?.orderId===subscriptionOrder&&billingState.checkoutOrder.status==='paid'))return shell(heading('ORI+','Seu Ori+ está ativo.','Seu pagamento foi confirmado e os benefícios estão disponíveis.')+'<a class="btn primary" href="#profile">Ver minha assinatura '+icon('arrow')+'</a>','profile');
  const copy={
    success:['PAGAMENTO RECEBIDO','Seu Ori+ está sendo confirmado.','Recebemos o retorno do pagamento. A liberação do acesso acontece assim que o Asaas confirmar a transação pelo webhook.','Voltar ao meu espaço'],
    canceled:['PAGAMENTO CANCELADO','Tudo bem. Seu caminho continua aberto.','O pagamento não foi concluído. Você pode voltar ao seu espaço e tentar novamente quando quiser.','Voltar ao meu espaço'],
    expired:['CHECKOUT EXPIRADO','O tempo desta página terminou.','Este checkout expirou. Você pode iniciar uma nova tentativa quando estiver pronta(o).','Tentar novamente']
  }[status]||['ORI+','Continue sua jornada com o Ori.','Escolha um plano para seguir.','Voltar ao meu espaço'];
  return shell('<section class="billing-result"><p class="eyebrow">'+copy[0]+'</p><div class="billing-result-symbol">✦</div><h1>'+copy[1]+'</h1><p>'+copy[2]+'</p><div class="center-actions"><a class="btn primary" href="#profile">'+copy[3]+' '+icon('arrow')+'</a></div></section>','profile');
}
let unitPurchase=null,unitPurchasePending=false;
const unitRequestKeys=new Map();
function unitPurchaseResultPage(id,returnStatus){
 const owner=authSession?.user?.id;
 if(!owner)return shell(heading('SEU PAGAMENTO','Entre para consultar sua compra.','A confirmação fica vinculada à sua conta.')+'<a class="btn primary" href="#auth">Entrar</a>','read');
 if(unitPurchase?.id!==id||unitPurchase?.owner!==owner){unitPurchase={id,owner,status:null,attempts:0};void loadUnitPurchase();}
 const paid=unitPurchase.status==='paid',sandbox=unitPurchase.environment==='sandbox';
 const terminal=['failed','refunded','suspended','review','canceled','expired'].includes(unitPurchase.status);
 const title=paid?(sandbox?'Pagamento de teste confirmado.':'Sua leitura avulsa está disponível.'):terminal?'Sua compra precisa de atenção.':returnStatus==='success'?'Confirmando seu pagamento.':'Consulte sua compra avulsa.';
 const body=paid?(sandbox?'A compra e o uso de teste foram registrados somente no Sandbox. Nenhum acesso ou pagamento de produção foi alterado.':'Você já pode voltar às tiragens e usar sua leitura.'):terminal?'O uso não foi liberado. Você pode consultar novamente ou voltar ao seu espaço.':'O uso será liberado após a confirmação do pagamento. Você pode voltar depois; sua compra fica vinculada à conta.';
 return shell('<section class="billing-result">'+heading('LEITURA AVULSA',title,body)+(unitPurchase.error?'<p role="alert">Não foi possível consultar agora. Tente novamente.</p>':'')+'<div class="center-actions">'+(!paid?'<button class="btn outline" data-action="refresh-unit-purchase" '+(unitPurchasePending?'disabled':'')+'>Consultar pagamento</button>':'')+'<a class="btn primary" href="#'+(unitPurchase.productCode?.startsWith('journey:')?'journey':'read')+'">Voltar às leituras '+icon('arrow')+'</a></div></section>','read');
}
async function loadUnitPurchase(){
 if(unitPurchasePending||!unitPurchase)return;
 const current=unitPurchase;unitPurchasePending=true;current.error=false;current.attempts++;
 try{
  const result=await authFlowApi.fetchUnitOrder(current.id);
  if(unitPurchase!==current||authSession?.user?.id!==current.owner)return;
  current.status=result.status;current.productCode=result.productCode;current.environment=result.environment;
  if(result.status==='paid')await commercialBenefits.load(current.owner,{force:true});
 }catch{if(unitPurchase===current)current.error=true;}
 finally{
  unitPurchasePending=false;
  if(unitPurchase===current&&authSession?.user?.id===current.owner&&currentPathRoute().startsWith('billing/')){
   render();
   if(!current.error&&['creating','pending'].includes(current.status)&&current.attempts<10)setTimeout(()=>{
    if(unitPurchase===current&&currentPathRoute().startsWith('billing/')&&document.visibilityState==='visible')void loadUnitPurchase();
   },3000);
  }
 }
}
app.addEventListener('click',async event=>{
 const button=event.target.closest('[data-action="unit-checkout"],[data-action="refresh-unit-purchase"]');if(!button)return;
 event.preventDefault();event.stopImmediatePropagation();
 if(button.dataset.action==='refresh-unit-purchase'){void loadUnitPurchase();return;}
 if(billingBusy)return;
 const owner=authSession?.user?.id,code=button.dataset.product,displayed=billingCatalog?.products.find(product=>product.code===code);
 if(!displayed?.availableForPurchase||!billingCatalog?.salesOpen)return;
 billingBusy=true;button.disabled=true;
 if(!unitRequestKeys.has(code))unitRequestKeys.set(code,crypto.randomUUID());
 try{
  const catalog=await loadBillingCatalog({force:true}),product=catalog?.products.find(item=>item.code===code);
  if(!catalog?.salesOpen||!product?.availableForPurchase)throw Object.assign(Error('sales_not_open'),{code:'sales_not_open'});
  if(product.priceId!==displayed.priceId||product.amountCents!==displayed.amountCents)throw Object.assign(Error('price_changed'),{code:'price_changed'});
  const result=await authFlowApi.createUnitCheckout(code,product.priceId,unitRequestKeys.get(code));
  if(authSession?.user?.id!==owner){billingBusy=false;return;}
  if(!result?.checkoutUrl)throw Error('checkout_url_missing');
  window.location.assign(result.checkoutUrl);
 }catch(error){
  if(['price_changed','asaas_checkout_failed','purchase_retry_required'].includes(error.code))unitRequestKeys.delete(code);
  if(error.code==='benefit_already_available'){await commercialBenefits.load(authSession?.user?.id,{force:true});toast('Você já tem um uso disponível para esta leitura.');}
  else toast(paymentErrorMessage(error.code)||(error.code==='checkout_in_progress'?'Seu pagamento está sendo preparado. Aguarde antes de tentar novamente.':'Não foi possível abrir o pagamento agora. Tente novamente em instantes.'));
  billingBusy=false;render();
 }
},true);
const originalRenderWithJourneyContext=render;
let billingBusy=false,billingState=null,billingStateLoaded=false,billingStateError=false,billingCancelRequested=false;
let billingConfirmationPending=false,billingConfirmationRunning=false,billingConfirmationOwner=null;
let billingConfirmationOrder=null;
let billingProfileRefreshPending=false,billingProfileCheckedAt=0,billingProfileOwner=null;
async function refreshProfileBillingState(force=false){
 const owner=authSession?.user?.id;
 if(!owner||billingProfileRefreshPending||!force&&billingProfileOwner===owner&&Date.now()-billingProfileCheckedAt<15000)return;
 billingProfileRefreshPending=true;billingProfileCheckedAt=Date.now();billingProfileOwner=owner;
 try{
  const state=await fetchBillingStatus();
  if(authSession?.user?.id!==owner)return;
  const changed=JSON.stringify([state.entitlement,state.subscription])!==JSON.stringify([billingState?.entitlement,billingState?.subscription]);
  billingState={...state,checkoutOrder:billingState?.checkoutOrder};billingStateLoaded=true;billingStateError=false;
  billingCancelRequested=Boolean(state.subscription?.cancel_at_period_end);
  if(changed){void refreshBenefits(true);render();}
 }catch{/* A failed refresh never changes access or erases the last known state. */}
 finally{billingProfileRefreshPending=false;}
}
async function startBillingConfirmation(orderId=billingConfirmationOrder){
 const owner=authSession?.user?.id;
 if(orderId&&!/^[0-9a-f-]{36}$/i.test(orderId))return;
 if(!owner||billingConfirmationRunning||hasActiveOriPlus()&&(!orderId||billingState?.checkoutOrder?.orderId===orderId&&billingState.checkoutOrder.status==='paid'))return;
 billingConfirmationOrder=orderId;
 billingConfirmationOwner=owner;billingConfirmationPending=true;billingConfirmationRunning=true;
 try{await pollBillingConfirmation({fetchStatus:async()=>{
   const [state,order]=await Promise.all([fetchBillingStatus(),orderId?authFlowApi.fetchSubscriptionOrder(orderId):null]);
   return {...state,checkoutOrder:order};},
  isConfirmed:state=>hasOfficialOriPlus(state?.entitlement)&&(!orderId||state.checkoutOrder?.orderId===orderId&&state.checkoutOrder.status==='paid'),
  shouldContinue:()=>authSession?.user?.id===owner&&billingConfirmationPending,
  wait:async ms=>{await new Promise(resolve=>setTimeout(resolve,ms));await waitForVisiblePage();},
  onStatus:(state,confirmed)=>{
   const changed=JSON.stringify(state)!==JSON.stringify(billingState);
   billingState=state;billingStateLoaded=true;billingStateError=false;
   if(confirmed){billingConfirmationPending=false;billingCancelRequested=false;void refreshBenefits(true);}
   if(changed||confirmed)render();
  }});
 }finally{billingConfirmationRunning=false;}
}
let billingCatalog=null,billingCatalogLoaded=false,billingCatalogError=false,billingCatalogPending=null,billingCatalogExpiresAt=0;
async function loadBillingCatalog({force=false}={}){
  if(billingCatalogPending)return billingCatalogPending;
  if(!force&&billingCatalogLoaded&&Date.now()<billingCatalogExpiresAt)return billingCatalog;
  billingCatalogPending=authFlowApi.fetchBillingCatalog({force}).then(catalog=>{billingCatalog=catalog;billingCatalogError=false;billingCatalogExpiresAt=Date.now()+60000;return catalog;}).catch(()=>{billingCatalog=null;billingCatalogError=true;return null;}).finally(()=>{billingCatalogLoaded=true;billingCatalogPending=null;render();});
  return billingCatalogPending;
}
function hasActiveOriPlus(){return hasOfficialOriPlus(billingState?.entitlement);}
async function loadCampaignBillingState(){if(billingStateLoaded||!authSession)return;billingStateLoaded=true;billingStateError=false;try{billingState=await fetchBillingStatus();}catch{billingStateError=true;}render();}
let oriReport=null,oriReportLoaded=false,oriReportBusy=false;
function selectedJourneyBenefit(){return journeyBenefitOptions.find(item=>item.type===oriReportPeriod)||journeyBenefitOptions[2];}
function oriJourneyReportPage(){
  const option=selectedJourneyBenefit(),snapshot=ensureBenefits(),item=snapshot.items?.find(i=>i.productCode===option.code);
  const back='<a class="text-link back-link" href="#journey">'+icon('back')+' Leituras da Jornada</a>';
  const title=back+heading('JORNADA DO ORI',option.name,'Uma leitura a partir dos registros que você autorizou neste período.');
  if(oriReportBusy||['pending','processing'].includes(oriReport?.status))return shell(title+'<section class="journey-status" role="status"><span class="loading-orbit">✦</span><p>Sua leitura está sendo preparada.</p><small>Você pode voltar depois; ela continuará sendo preparada.</small></section>','journey');
  if(oriReport?.status==='completed')return shell(title+campaignReportOutput(oriReport)+'<a class="btn outline" href="#journal">Revisitar meu Diário</a>','journey');
  if(!snapshot.items)return shell(title+benefitStatus(null,{loading:!snapshot.error,error:Boolean(snapshot.error)})+(snapshot.error?'<button class="btn outline" data-action="refresh-benefits">Tentar novamente</button>':''),'journey');
  if(!state.aiConsent.granted)return shell(title+'<section class="journey-empty"><p>Antes de preparar sua leitura, autorize quais registros o Ori pode considerar.</p><a class="btn primary" href="#profile">Escolher minhas autorizações</a></section>','journey');
  const access=item?.access;
  if(oriReport?.status==='failed')return shell(title+'<p>Seus registros continuam guardados. Retome a mesma leitura sem gastar outro uso.</p>'+('<p class="auth-error" role="alert">'+esc(oriReportError)+'</p>')+'<button class="btn primary" data-action="request-journey-report">Retomar minha leitura</button>','journey');
  return shell(title+(oriReport?.status==='insufficient_data'?'<p>Ainda falta um pouco de percurso: guarde pelo menos três registros em dois dias diferentes. Seu uso não foi consumido.</p>':'')+benefitStatus(access)+(oriReportError?'<p class="auth-error" role="alert">'+esc(oriReportError)+'</p>':'')+(access?.allowed?'<button class="btn primary" data-action="request-journey-report">Preparar minha leitura '+icon('arrow')+'</button>':benefitActions(access,{salesOpen:billingCatalog?.salesOpen,product:billingCatalog?.products.find(p=>p.code===option.code)})),'journey');
}
async function loadOriReport(){
 if(oriReportBusy||oriReportLoaded||!authSession)return;
 const user=authSession.user.id,period=oriReportPeriod;oriReportBusy=true;
 try{await commercialBenefits.load(user);if(authSession?.user?.id!==user||period!==oriReportPeriod)return;
 const item=benefitsState().items?.find(i=>i.productCode===selectedJourneyBenefit().code);
 if(item?.subject){const {data,error}=await getJourneyReport(item.subject.id);if(error)throw error;oriReport=data;}else oriReport=null;
 oriReportLoaded=true;oriReportError='';
 }catch{oriReportLoaded=true;oriReportError='Não foi possível consultar sua leitura. Tente novamente.';}
 finally{oriReportBusy=false;render();if(['pending','processing'].includes(oriReport?.status))setTimeout(()=>{if(oriReportPeriod!==period||authSession?.user?.id!==user)return;oriReportLoaded=false;void loadOriReport();},4000);}
}
async function requestOriReport(){
 if(oriReportBusy)return;const previous=oriReport,period=oriReportPeriod,user=authSession?.user?.id;oriReportBusy=true;oriReportError='';render();
 try{let reportId=previous?.id;
 if(previous?.status==='failed'&&reportId){const {error}=await authFlowApi.retryCommercialJourney(reportId);if(error)throw error;}
 else{const {data,error}=await requestJourneyReport(period);if(error)throw error;const row=firstRow(data);if(row?.status==='insufficient_data'){oriReport={status:'insufficient_data'};oriReportLoaded=true;return;}if(!row?.report_id)throw Error('report_not_created');reportId=row.report_id;}
 const {data,error}=await getJourneyReport(reportId);if(error)throw error;if(authSession?.user?.id===user&&oriReportPeriod===period)oriReport=data;
 await commercialBenefits.load(user,{force:true});oriReportLoaded=true;
 }catch(error){oriReport=previous;oriReportError=String(error?.message||'').includes('consent_required')?'Escolha suas autorizações no Perfil para continuar.':String(error?.message||'').includes('benefit_not_available')?'Este benefício não está mais disponível. Confira seus usos novamente.':'Não foi possível preparar sua leitura agora. Seus registros continuam guardados.';}
 finally{oriReportBusy=false;render();if(['pending','processing'].includes(oriReport?.status))setTimeout(()=>{if(oriReportPeriod!==period||authSession?.user?.id!==user)return;oriReportLoaded=false;void loadOriReport();},1500);}
}
function oriPlusPanel(){
  if(!billingApiUrl)return renderBillingOffers(null);
  if(!billingCatalogLoaded&&!billingCatalogPending)void loadBillingCatalog();
  if(!billingCatalogLoaded)return '<section class="settings-panel oriplus-panel"><p class="eyebrow">ORI+</p><p role="status">Consultando os planos disponíveis…</p></section>';
  if(billingCatalogError)return '<section class="settings-panel oriplus-panel"><p class="eyebrow">ORI+</p><p>Não foi possível consultar os planos agora.</p><button class="btn outline" data-action="retry-billing-catalog">Tentar novamente</button></section>';
  return renderBillingOffers(billingCatalog,{busy:billingBusy});
}
function oriPlusPanelForState(){
  const subscription=billingState?.subscription;
  if(billingConfirmationPending&&billingConfirmationOwner===authSession?.user?.id)return '<section class="settings-panel oriplus-panel"><p class="eyebrow">ORI+</p><h2>Estamos aguardando a confirmação do pagamento.</h2><p role="status">Seu acesso já pago continua disponível. A nova assinatura será liberada após a confirmação do Asaas.</p><button class="btn outline" data-action="refresh-subscription-payment">Atualizar confirmação</button></section>';
  if(hasActiveOriPlus()){
    const until=billingState.entitlement.paid_through_at?dateLabel(billingState.entitlement.paid_through_at):'';
    const canceled=subscription?.cancel_at_period_end||billingCancelRequested;
    const planName={ori_plus_monthly:'Ori+ mensal',ori_plus_semiannual:'Ori+ semestral',ori_plus_annual:'Ori+ anual'}[subscription?.plan_code]||'Ori+';
    if(!billingCatalogLoaded&&!billingCatalogPending)void loadBillingCatalog();
    const offers=billingCatalog?.salesOpen?renderBillingOffers(billingCatalog,{busy:billingBusy,reselect:true,currentPlan:subscription?.plan_code}):'';
    return '<section class="settings-panel oriplus-panel"><p class="eyebrow">ORI+</p><h2>'+esc(canceled?'Sua renovação foi cancelada.':planName+' está ativo.')+'</h2><p>'+esc(until?'Seu acesso continua disponível até '+until+'.':'Seu acesso está liberado.')+'</p><p>As leituras que você guardar continuam acessíveis mesmo depois desse período.</p>'+(subscription&&!canceled?btn('Cancelar renovação','billing-cancel','outline'):'')+(subscription?'<p class="local-note">'+(canceled?'Nenhuma nova renovação será solicitada.':'Cancelar a renovação preserva o período que já foi pago.')+'</p>':'')+'</section>'+offers;
  }
  if(billingConfirmationPending&&billingConfirmationOwner===authSession?.user?.id)return '<section class="settings-panel oriplus-panel"><p class="eyebrow">ORI+</p><h2>Estamos aguardando a confirmação do pagamento.</h2><p role="status">Se você já concluiu o checkout, não precisa assinar novamente. A liberação acontece após a confirmação do Asaas.</p><button class="btn outline" data-action="refresh-subscription-payment">Atualizar confirmação</button></section>';
  return oriPlusPanel();
}
app.addEventListener('click',event=>{if(!event.target.closest('[data-action="refresh-subscription-payment"]'))return;event.preventDefault();void startBillingConfirmation();},true);
const oriPlusPanelForStateBase=oriPlusPanelForState;
oriPlusPanelForState=function(){const html=oriPlusPanelForStateBase();return hasActiveOriPlus()?html.replace('</section>','<div class="center-actions"><a class="btn primary" href="#journey-report">Abrir leitura da Jornada '+icon('arrow')+'</a></div></section>'):html;};
app.addEventListener('click',event=>{if(!event.target.closest('[data-action="retry-journey-access"]'))return;event.preventDefault();billingStateLoaded=false;billingStateError=false;void loadCampaignBillingState();},true);
const profilePageWithoutBilling=profilePage;
let refundPayments=null,refundOwner=null,refundLoading=false,refundError=false,refundBusy=false,refundReceipt=null;
async function loadRefundPayments(force=false){
 const owner=authSession?.user?.id;if(!owner||!billingApiUrl||refundLoading)return;
 if(refundOwner!==owner){refundPayments=null;refundReceipt=null;refundOwner=owner;refundError=false;}
 if(!force&&(refundPayments||refundError))return;
 refundLoading=true;
 try{const result=await authFlowApi.fetchRefundPayments();if(authSession?.user?.id===owner){refundPayments=result.payments;refundError=false;
  if(refundReceipt){const updated=refundPayments.find(p=>p.request?.id===refundReceipt.id)?.request;if(updated)refundReceipt=updated;}
 }}
 catch{if(authSession?.user?.id===owner)refundError=true;}
 finally{refundLoading=false;render();}
}
profilePage=function(){void refreshProfileBillingState();void loadRefundPayments();const sameOwner=refundOwner===authSession?.user?.id;const refunds=billingApiUrl?renderRefundPanel({payments:sameOwner?refundPayments:null,loading:refundLoading,error:sameOwner&&refundError,busy:refundBusy,receipt:sameOwner?refundReceipt:null}):'';return profilePageWithoutBilling().replace('<div class="center-actions">',oriPlusPanelForState()+refunds+'<div class="center-actions">');};
app.addEventListener('click',event=>{
 const button=event.target.closest('[data-action="request-refund"], [data-action="refresh-refunds"]');if(!button)return;
 event.preventDefault();event.stopImmediatePropagation();
 if(button.dataset.action==='refresh-refunds'){void loadRefundPayments(true);return;}
 if(refundBusy)return;
 const automatic=button.dataset.automatic==='true',used=button.dataset.used==='true',payment=button.dataset.payment,owner=authSession?.user?.id;
 const reason=document.getElementById(`refund-reason-${payment}`)?.value||'';
 confirmDialog(automatic?'Solicitar reembolso integral?':'Solicitar atendimento?',automatic?
  'Vamos registrar seu arrependimento e solicitar a devolução integral deste pagamento. A renovação vinculada será encerrada. Seu Diário e leituras guardadas permanecem acessíveis.':
  used?'Vamos registrar seu contato sobre a leitura realizada, com protocolo e data do pedido. A equipe avaliará sua solicitação conforme seus direitos. A devolução ainda não está confirmada.':
  'Vamos registrar sua solicitação para atendimento. Fora dos sete dias, o caso será avaliado conforme seus direitos; a devolução ainda não está confirmada.',()=>{
   refundBusy=true;render();
   void authFlowApi.requestPaymentRefund(payment,reason).then(async result=>{
    if(authSession?.user?.id!==owner)return;
    refundReceipt=result.request;toast('Solicitação recebida. Seu protocolo está no Perfil.');
    await loadRefundPayments(true);
    for(let attempt=0;attempt<5&&authSession?.user?.id===owner&&['requested','submitted'].includes(refundReceipt?.status);attempt++){
     await new Promise(resolve=>setTimeout(resolve,3000));
     if(authSession?.user?.id!==owner)break;
     await loadRefundPayments(true);
    }
    if(authSession?.user?.id===owner){await refreshProfileBillingState(true);void refreshBenefits(true);}
   }).catch(()=>{if(authSession?.user?.id===owner)toast('Não foi possível confirmar o recebimento. Atualize as solicitações antes de tentar novamente.');})
   .finally(()=>{refundBusy=false;render();});
 },automatic?'Solicitar reembolso':'Registrar solicitação');
},true);
app.addEventListener('click',e=>{const b=e.target.closest('[data-action="billing-cancel"]');if(!b)return;e.preventDefault();e.stopImmediatePropagation();if(billingBusy||billingCancelRequested)return;confirmDialog('Cancelar o Ori+?','A assinatura será cancelada no Asaas. Seu acesso permanece até a confirmação do cancelamento.',()=>{billingBusy=true;render();void cancelOriPlusSubscription().then(()=>{billingCancelRequested=true;toast('Solicitação de cancelamento enviada.');}).catch(error=>{toast(error.code==='billing_subscription_not_found'?'Não encontramos uma assinatura ativa para cancelar.':'Não foi possível cancelar agora. Tente novamente em instantes.');}).finally(()=>{billingBusy=false;render();});},'Cancelar assinatura');},true);
app.addEventListener('click',e=>{
  const button=e.target.closest('[data-action="billing-checkout"]');
  if(!button)return;
  e.preventDefault();e.stopImmediatePropagation();
  if(hasActiveOriPlus()){
   confirmDialog('Contratar uma nova assinatura?','Ela começa após a confirmação do pagamento, com cobrança integral e sem abatimento dos dias restantes. Só depois dessa confirmação a renovação do plano anterior será cancelada.',()=>void checkoutOriPlan(button.dataset.plan),'Continuar para pagamento');
   return;
  }
  void checkoutOriPlan(button.dataset.plan);
},true);
async function checkoutOriPlan(planCode){
  if(billingBusy)return;
  const displayed=billingCatalog?.plans.find(plan=>plan.code===planCode);
  if(!billingCatalog?.salesOpen||!displayed){toast('As contratações ainda não estão disponíveis.');return;}
  billingBusy=true;render();
  try{
    const catalog=await loadBillingCatalog({force:true});
    const current=catalog?.plans.find(plan=>plan.code===displayed.code);
    if(current?.availableForPurchase===false)throw Object.assign(Error('PRICE_APPROVAL_REQUIRED'),{code:'PRICE_APPROVAL_REQUIRED'});
    if(!catalog?.salesOpen||!current)throw Object.assign(Error('sales_not_open'),{code:'sales_not_open'});
    if(current.priceId!==displayed.priceId||current.amountCents!==displayed.amountCents)throw Object.assign(Error('price_changed'),{code:'price_changed'});
    const result=await createOriPlusCheckout(current.code,current.priceId);
    if(!result?.checkoutUrl)throw Error('checkout_url_missing');
    window.location.assign(result.checkoutUrl);
  }catch(error){
    billingBusy=false;
    toast(paymentErrorMessage(error.code)||(error.code==='price_changed'?'Os valores foram atualizados. Confira o plano antes de continuar.':error.code==='sales_not_open'?'As contratações ainda não estão disponíveis.':'Não foi possível abrir o pagamento agora. Tente novamente em instantes.'));
    render();
  }
}
app.addEventListener('click',e=>{const b=e.target.closest('[data-action="retry-billing-catalog"]');if(!b)return;e.preventDefault();billingCatalogLoaded=false;void loadBillingCatalog({force:true});render();},true);
document.addEventListener('visibilitychange',()=>{if(document.visibilityState==='visible'&&authSession&&billingCatalogLoaded&&Date.now()>=billingCatalogExpiresAt)void loadBillingCatalog({force:true});});
document.addEventListener('visibilitychange',()=>{if(document.visibilityState==='visible'&&currentPathRoute().split('?')[0]==='profile')void refreshProfileBillingState();});
window.addEventListener('focus',()=>{if(currentPathRoute().split('?')[0]==='profile')void refreshProfileBillingState();});
app.addEventListener('click',e=>{const b=e.target.closest('[data-action="request-journey-report"]');if(!b)return;e.preventDefault();e.stopImmediatePropagation();void requestOriReport();},true);
render=function(){
  const query=new URLSearchParams(location.search.slice(1));
  journeyCampaignSlug=query.get('campaign')||null;
  const currentRoute=currentPathRoute().split('?')[0].split('/');if(commercialViewOwner!==authSession?.user?.id){commercialViewOwner=authSession?.user?.id;commercialBenefits.clear();oriReport=null;oriReportLoaded=false;oriReportError='';}
  if(currentRoute[0]==='billing'){app.innerHTML=billingResultPage(currentRoute[1]);return;}
  if(currentRoute[0]==='journey-report'){const period=new URLSearchParams(location.search).get('period')||'monthly';if(period!==oriReportPeriod){oriReportPeriod=journeyBenefitOptions.some(o=>o.type===period)?period:'monthly';oriReport=null;oriReportLoaded=false;}if(!oriReportLoaded&&!oriReportBusy)void loadOriReport();app.innerHTML=oriJourneyReportPage();return;}
  if(currentPathRoute().split('?')[0]==='campaign/report'&&campaignPhase(campaignConfig)==='retention'&&!billingStateLoaded)void loadCampaignBillingState();
  if(['campaign/report','campaign/readings'].includes(currentPathRoute().split('?')[0])&&campaignModeActive()&&!campaignReportLoaded&&!campaignReportBusy)void loadCampaignReport();
  if(currentPathRoute().split('?')[0]==='history'&&!campaignReportLoaded&&!campaignReportBusy)void loadCampaignReport();
  return originalRenderWithJourneyContext();
};
const legacyAuthPage=authPage;
authPage=function(){
  const sentStage=authStage==='sent';
  const codeStage=authStage==='code';
  const waitingStage=sentStage||codeStage;
  const authCooldown=authCooldownUntil>Date.now();
  const title=sentStage?'Confira seu e-mail.':codeStage?'Informe seu código de acesso.':'Sua jornada continua aqui.';
  const description=sentStage?`Enviamos um link de acesso para <strong>${esc(authEmail)}</strong>. Clique no link ou informe o código de 8 dígitos abaixo. Se este for seu primeiro acesso, o link também confirma seu e-mail.`:codeStage?`Enviamos um código de acesso para <strong>${esc(authEmail)}</strong>.`:'Digite seu e-mail. Enviaremos um link ou código de acesso, sem senha.';
  const tokenField=waitingStage?`<label for="auth-token">Código de acesso <small>(se recebido)</small></label><input id="auth-token" name="token" type="text" inputmode="numeric" autocomplete="one-time-code" pattern="[0-9]{8}" minlength="8" maxlength="8" placeholder="00000000"><p class="auth-help">Se você abrir o link recebido, o acesso continua automaticamente.</p>`:'';
  const buttonLabel=sentStage?'Continuar':codeStage?'Confirmar com código':'Enviar acesso '+icon('arrow');
  return `<div class="entrance"><aside class="entrance-aside"><div class="brand">${brand()}</div><div class="entrance-quote"><span class="eyebrow">UM ESPAÇO SEU</span><h2>Volte para<br>o seu Ori.</h2><p>Entre com segurança<br>e continue sua jornada.</p></div><span class="small-ornament">✦ &nbsp; SUAS PALAVRAS, NO SEU TEMPO &nbsp; ✦</span></aside><main class="onboarding auth-onboarding" style="--intro-image:url('/assets/mist.webp')"><div class="intro-brand">TAROT ORI</div><div class="auth-symbol">✦</div><div class="onboard-copy"><p class="eyebrow">${waitingStage?'ACESSE SUA CONTA':'ENTRAR OU CRIAR CONTA'}</p><h1>${title}</h1><p>${description}</p></div><form id="auth-form" class="auth-form"><label for="auth-email">Seu e-mail</label><input id="auth-email" name="email" type="email" autocomplete="email" inputmode="email" required placeholder="voce@exemplo.com" value="${esc(authEmail)}" ${waitingStage?'readonly':''}>${tokenField}${authError?`<p class="auth-error" role="alert">${esc(authError)}</p>`:''}<button class="btn primary wide" type="submit" ${authBusy||authCooldown?'disabled':''}>${authBusy?'Aguarde…':authCooldown?'Aguarde alguns segundos…':buttonLabel}</button></form><div class="auth-links">${waitingStage?btn('Usar outro e-mail','auth-edit-email','text'):''}${waitingStage?btn('Enviar novamente','auth-resend','text'):''}${btn('Voltar','auth-back','text')}</div></main></div>`;
};
requestAuthCode=async function(email){
  const normalizedEmail=String(email||'').trim().toLowerCase();
  let activeSession=authSession;
  if(!activeSession){
    try{const {data,error}=await getCurrentSession();if(!error)activeSession=data?.session||null;}catch{}
  }
  if(activeSession?.user?.email?.trim().toLowerCase()===normalizedEmail){
    authSession=activeSession;authReady=true;authBusy=true;authError='';
    try{await hydrateAccount();authStage='email';listenStep=-2;navigate(afterLoginRoute());}
    finally{authBusy=false;}
    return;
  }
  if(authCooldownUntil>Date.now()){authError='Aguarde alguns segundos antes de tentar novamente.';render();return;}
  authCooldownUntil=Date.now()+3500;window.setTimeout(()=>{if(authCooldownUntil<=Date.now())render();},3600);
  authBusy=true;authError='';authEmail=email;render();
  try{
    const flow=await authFlowApi.lookupEmailAuthFlow(email);
    if(flow==='code'){
      const {error}=await sendAccessCode(email);if(error)throw error;
      authStage='code';
    }else{
      const response=flow==='signup'?await authFlowApi.sendSignupConfirmation(email):await authFlowApi.resendSignupConfirmation(email);
      const {data,error}=response;if(error)throw error;
      if(data?.session){authSession=data.session;await hydrateAccount();authBusy=false;authStage='email';listenStep=-2;navigate(afterLoginRoute());return;}
      authStage='confirmation';
    }
    authBusy=false;render();
  }catch(error){authBusy=false;authError=authFlowApi.readableAuthRequestError(error);render();}
};
authPage=function(){
  const confirmationStage=authStage==='confirmation',codeStage=authStage==='code',waitingStage=confirmationStage||codeStage,authCooldown=authCooldownUntil>Date.now();
  const title=confirmationStage?'Confirme seu e-mail.':codeStage?'Digite seu código de acesso.':'Sua jornada continua aqui.';
  const description=confirmationStage?`Enviamos um link de confirmação para <strong>${esc(authEmail)}</strong>. Ao clicar nele, seu e-mail será confirmado e você entrará automaticamente.`:codeStage?`Enviamos um código de 8 dígitos para <strong>${esc(authEmail)}</strong>.`:'Digite seu e-mail. Vamos consultar sua conta e mostrar o próximo passo.';
  const tokenField=codeStage?'<label for="auth-token">Código de acesso</label><input id="auth-token" name="token" type="text" inputmode="numeric" autocomplete="one-time-code" pattern="[0-9]{8}" minlength="8" maxlength="8" required placeholder="00000000">':'';
  const action=confirmationStage?`<button class="btn outline" type="button" data-action="auth-resend" ${authBusy||authCooldown?'disabled':''}>${authBusy?'Aguarde…':'Reenviar confirmação'}</button>`:`<button class="btn primary wide" type="submit" ${authBusy||authCooldown?'disabled':''}>${authBusy?'Aguarde…':authCooldown?'Aguarde alguns segundos…':codeStage?'Confirmar e entrar':'Continuar '+icon('arrow')}</button>`;
  return `<div class="entrance"><aside class="entrance-aside"><div class="brand">${brand()}</div><div class="entrance-quote"><span class="eyebrow">UM ESPAÇO SEU</span><h2>Volte para<br>o seu Ori.</h2><p>Entre com segurança<br>e continue sua jornada.</p></div><span class="small-ornament">✦ &nbsp; SUAS PALAVRAS, NO SEU TEMPO &nbsp; ✦</span></aside><main class="onboarding auth-onboarding" style="--intro-image:url('/assets/mist.webp')"><div class="intro-brand">TAROT ORI</div><div class="auth-symbol">✦</div><div class="onboard-copy"><p class="eyebrow">${confirmationStage?'CONFIRME SEU E-MAIL':codeStage?'ACESSO À SUA CONTA':'ENTRAR OU CRIAR CONTA'}</p><h1>${title}</h1><p>${description}</p></div><form id="auth-form" class="auth-form"><label for="auth-email">Seu e-mail</label><input id="auth-email" name="email" type="email" autocomplete="email" inputmode="email" required placeholder="voce@exemplo.com" value="${esc(authEmail)}" ${waitingStage?'readonly':''}>${tokenField}${authError?`<p class="auth-error" role="alert">${esc(authError)}</p>`:''}${action}</form><div class="auth-links">${waitingStage?btn('Usar outro e-mail','auth-edit-email','text'):''}${codeStage?btn('Enviar outro código','auth-resend','text'):''}${btn('Voltar','auth-back','text')}</div></main></div>`;
};
async function continueAfterEmailConfirmation(){
  authBusy=true;authError='';render();
  try{
    const {data,error}=await getCurrentSession();
    if(error)throw error;
    if(!data?.session){authBusy=false;authError='Ainda não encontramos a confirmação. Clique no link recebido e tente novamente.';render();return;}
    authSession=data.session;
    await hydrateAccount();
    authBusy=false;authStage='email';listenStep=-2;navigate(afterLoginRoute());
  }catch{
    authBusy=false;authError='Ainda não foi possível confirmar seu e-mail. Abra o link recebido e tente novamente.';render();
  }
}
function campaignJoinFormMarkup(){return `<form id="campaign-join-form" class="campaign-join-form"><label for="campaign-intention">O que você deseja levar para esses dias? <small>(opcional)</small></label><textarea id="campaign-intention" name="intention" maxlength="500" placeholder="Uma palavra, uma frase ou apenas uma sensação."></textarea><button class="btn primary" type="submit" ${campaignBusy?'disabled':''}>${campaignBusy?'Entrando…':'Entrar na Jornada '+icon('arrow')}</button></form>`;}
function campaignIntentionFormMarkup(){return `<form id="campaign-intention-form" class="campaign-join-form"><label for="campaign-intention">Sua intenção</label><textarea id="campaign-intention" name="intention" maxlength="500" placeholder="Uma palavra, uma frase ou um jeito de viver o novo ano.">${esc(campaignParticipant?.intention||'')}</textarea><button class="btn outline" type="submit" ${campaignBusy?'disabled':''}>${campaignBusy?'Guardando…':'Guardar minha intenção'}</button></form>`;}
const journalPageBeforeCampaignReturn=journalPage;
journalPage=function(){return addCampaignReturnLink(journalPageBeforeCampaignReturn());};
const entryPageBeforeCampaignReturn=entryPage;
entryPage=function(id){return addCampaignReturnLink(entryPageBeforeCampaignReturn(id));};
function stagedCampaignPage(){const phase=campaignPhase(campaignConfig);const joined=Boolean(internalCampaignPreview()||campaignParticipant||state.campaign.slug===campaignConfig.slug|| (authSession&&['activation','analysis','closing','retention'].includes(phase)));const copy={draft:['EM PREPARAÇÃO','Sua Jornada 2027 está sendo preparada.','Em breve, este espaço vai acompanhar sua passagem de ciclo.'],prelaunch:['A JORNADA SE APROXIMA','Seu 2027 começa antes da virada.','A entrada será liberada em 20/12. O Tarot Ori original continua disponível enquanto isso.'],activation:['SUA JORNADA 2027','Comece pelo que está presente agora.','De 20 a 25/12, registre sua Carta do Dia e suas palavras.'],analysis:['SUA JORNADA 2027','Veja sua jornada até aqui.','A partir de 22/12, sua leitura da Jornada fica disponível depois que você guardar três Cartas do Dia. Cada pessoa acessa no seu próprio tempo.'],closing:['SUA JORNADA 2027','Feche o ciclo com mais cuidado.','Nos dias 30 e 31/12, reconheça o que 2026 deixou e escolha uma direção para 2027.'],retention:['SUA JORNADA 2027','Continue observando o que se move.','De 01 a 07/01, acompanhe seu caminho e conheça a oferta oficial do Ori.'],ended:['JORNADA ARQUIVADA','O encontro continua no seu histórico.','A experiência especial foi encerrada, mas tudo o que você guardou continua acessível no Tarot Ori original.']}[phase]||['TAROT ORI','Uma jornada para olhar com mais cuidado.','Este espaço pertence ao Tarot Ori.'];let action='';if(phase==='ended')action='<a class="btn outline" href="#journal">Revisitar meu Diário '+icon('arrow')+'</a>';else if(!supabaseConfigured||!authSession)action='<a class="btn primary" href="#auth">Entrar para começar '+icon('arrow')+'</a>';else if(phase==='activation')action='<a class="btn primary" href="#campaign/moment">Abrir Carta do Dia '+icon('arrow')+'</a>';else if(phase==='analysis')action='<div class="stack-actions"><a class="btn primary" href="#campaign/report">Abrir leitura da Jornada '+icon('arrow')+'</a><a class="btn outline" href="#campaign/moment">Carta do Dia '+icon('sun')+'</a></div>'+campaignIntentionFormMarkup();else if(phase==='closing')action='<div class="stack-actions"><a class="btn primary" href="#campaign/closing">Tiragem de encerramento '+icon('arrow')+'</a><a class="btn outline" href="#campaign/report">Revisitar leitura</a></div>'+campaignIntentionFormMarkup();else if(phase==='retention')action='<div class="stack-actions"><a class="btn primary" href="#campaign/report">Revisitar minha Jornada '+icon('arrow')+'</a><a class="btn outline" href="#journal">Abrir meu Diário</a></div>';const tools=joined&&phase==='activation'?'<div class="campaign-tools"><a class="btn outline" href="#campaign/moment">Carta do Dia '+icon('sun')+'</a><a class="btn outline" href="#journal/new?campaign='+encodeURIComponent(campaignConfig.slug)+'">Guardar uma reflexão '+icon('book')+'</a></div>':'';const backLink=campaignModeActive()?'':`<a class="text-link campaign-back" href="#campaign">Voltar &agrave; Jornada ${icon('arrow')}</a>`;return shell(`<section class="campaign-entry"><img class="campaign-orbit" src="/capture-assets/logo.png" alt="Tarot Ori"><p class="eyebrow">${copy[0]}</p><h1>${copy[1]}</h1><p class="campaign-lede">${copy[2]}</p><div class="campaign-steps"><span><b>01</b> perceber o agora</span><span><b>02</b> fechar o ciclo</span><span><b>03</b> escolher uma direção</span></div><div class="center-actions">${action}</div>${tools}${backLink}</section>`,'campaign');}
campaignPage=stagedCampaignPage;
const stagedCampaignPageForActivation=campaignPage;
function campaignTimelineMarkup(){
  if(!campaignModeActive()||(!internalCampaignPreview()&&!campaignParticipant&&state.campaign.slug!==campaignConfig.slug))return '';
  const previewPhase=internalCampaignPreview(),previewDay=internalCampaignPreviewDay();
  const previewRange=previewPhase==='activation'?[20,25]:previewPhase==='analysis'?[26,29]:previewPhase==='closing'?[30,31]:null;
  const previewControls=previewRange?`<div class="campaign-preview-controls"><p><strong>Prévia interna:</strong> escolha uma data para percorrer a experiência sem esperar pelo calendário real. As cartas simuladas ficam somente neste navegador e não entram na leitura da Jornada.</p><div role="group" aria-label="Data simulada da campanha">${Array.from({length:previewRange[1]-previewRange[0]+1},(_,index)=>{const day=previewRange[0]+index,value=`2026-12-${String(day).padStart(2,'0')}`;return `<button type="button" data-action="campaign-preview-day" data-value="${value}" aria-pressed="${previewDay===value}">${String(day).padStart(2,'0')}/12</button>`;}).join('')}</div></div>`:'';
  const days=new Map();
  const getDay=(date)=>{const key=localDate(new Date(date));if(!days.has(key))days.set(key,{date:key,readings:[],reports:[]});return days.get(key);};
  state.readings.filter(reading=>reading.campaignSlug===campaignConfig.slug&&reading.cards?.length).forEach(reading=>getDay(reading.date).readings.push(reading));
  campaignReports.filter(report=>report.status==='completed'&&report.report_type==='campaign'&&report.prompt_version==='journey-report-campaign-v4'&&report.campaign_slug===campaignConfig.slug).forEach(report=>getDay(report.created_at).reports.push(report));
  const ordered=[...days.values()].sort((a,b)=>b.date.localeCompare(a.date));
  const contents=ordered.map(day=>{
    const readings=day.readings.sort((a,b)=>Date.parse(a.date)-Date.parse(b.date)).map(reading=>{
      const firstCard=byId[reading.cards[0]],spread=allSpreads.find(item=>item.id===reading.spread);
      const title=reading.spread==='daily'?'Carta do dia':spread?.name||'Tiragem';
      const names=reading.cards.map((id,index)=>`${byId[id]?.name||'Carta'}${reading.orientations?.[index]==='reversed'?' · invertida':''}`).join(' · ');
      const reflection=readingNoteEntry(reading);
      return `<a class="campaign-timeline-reading" href="#reading/${encodeURIComponent(reading.id)}">${firstCard?`<img src="${firstCard.image}" alt="">`:''}<span><small>${esc(title)}</small><strong>${esc(names)}</strong>${reflection?`<span class="campaign-timeline-reflection"><small>REFLEXÃO DA LEITURA</small><p>${esc(reflection.body.slice(0,220))}${reflection.body.length>220?'…':''}</p></span>`:''}<em>Ver leitura ${icon('arrow')}</em></span></a>`;
    }).join('');
    const reports=day.reports.sort((a,b)=>Date.parse(a.created_at)-Date.parse(b.created_at)).map(report=>`<button type="button" class="campaign-timeline-report" data-action="open-campaign-report" data-id="${esc(report.id)}"><span class="campaign-timeline-entry-icon">${icon('spark')}</span><span><small>Leitura da Jornada</small><strong>Um novo olhar sobre o seu ciclo</strong><p>${esc(report.output?.summary||'Sua leitura reúne as cartas e palavras que você guardou.')}</p><em>Revisitar leitura ${icon('arrow')}</em></span></button>`).join('');
    return `<article class="campaign-timeline-day"><time datetime="${esc(day.date)}">${esc(dateLabel(new Date(`${day.date}T12:00:00`),true))}</time><div>${readings}${reports}</div></article>`;
  }).join('');
  const joinedAt=campaignParticipant?.joined_at||state.campaign.joinedAt;
  const startedAfterLaunch=joinedAt&&localDate(new Date(joinedAt))>localDate(new Date(campaignConfig.startsAt));
  const lateNote=startedAfterLaunch?`<p class="campaign-timeline-note">Sua jornada começou em ${esc(dateLabel(joinedAt,true))}. As cartas dos dias anteriores não ficam disponíveis; daqui em diante, você pode seguir com a Jornada até o encerramento.</p>`:'';
  return `<section class="campaign-timeline">${previewControls}<div class="campaign-timeline-heading"><p class="eyebrow">SEU PERCURSO</p><h2>Cartas e palavras que você guardou.</h2><p>As tiragens aparecem aqui em ordem de data. Reflexões ligadas a uma tiragem acompanham a carta.</p></div>${lateNote}${contents?`<div class="campaign-timeline-list">${contents}</div>`:`<div class="campaign-timeline-empty">${icon('leaf')}<p>Seu percurso começa quando você guardar a primeira carta.</p></div>`}</section>`;
}
function campaignReportArchiveMarkup(){
  const reports=campaignReports.filter(report=>report.status==='completed'&&report.report_type==='campaign'&&report.prompt_version==='journey-report-campaign-v4'&&report.campaign_slug===campaignConfig.slug);
  if(!reports.length)return '';
  return `<section class="history-campaign-reports"><p class="eyebrow">LEITURAS DA JORNADA</p><div>${reports.map(report=>`<button type="button" class="history-campaign-report" data-action="open-campaign-report" data-id="${esc(report.id)}"><span class="history-campaign-report-icon">${icon('spark')}</span><span class="history-campaign-report-copy"><small>Jornada 2027 · ${esc(dateLabel(report.created_at,true))}</small><strong>Um novo olhar sobre o seu ciclo</strong><p>${esc(report.output?.summary||'Sua leitura reúne as cartas e palavras que você guardou.')}</p><em>Abrir leitura ${icon('arrow')}</em></span></button>`).join('')}</div></section>`;
}
campaignPage=function(){let html=stagedCampaignPageForActivation();html=html.replace('De 20 a 25/12, registre sua Carta do Dia e suas palavras.','Tire a Carta do Dia e guarde suas palavras. A leitura começa após três cartas.');if(campaignPhase(campaignConfig)==='retention'&&!campaignParticipant&&!state.campaign.slug)html=html.replace(/<form id="campaign-join-form"[\s\S]*?<\/form>/,'<p class="campaign-analysis-gate">A etapa de entrada terminou em 31/12. A leitura da Jornada agora faz parte da oferta oficial do Ori+.</p><a class="btn primary" href="#profile">Conhecer o Ori+ '+icon('arrow')+'</a>');if(campaignActivationLimited())html=html.replace('href="#home">Carta do Dia','href="#campaign/moment">Carta do Dia').replace(/<a class="btn outline" href="#campaign\/moment">Carta do Dia[\s\S]*?<\/a>/,'').replace(/<a class="text-link campaign-back" href="#home">[\s\S]*?<\/a>/,'');return html;};
const historyPageBeforeCampaignTimeline=historyPage;
app.addEventListener('click',event=>{const button=event.target.closest('[data-action="open-campaign-report"]');if(!button)return;event.preventDefault();campaignReport=campaignReports.find(report=>report.id===button.dataset.id)||campaignReport;navigate('campaign/readings');});
historyPage=function(){if(campaignModeActive())return shell(`<a class="text-link back-link" href="#journal">${icon('back')} Voltar ao Diário</a>${campaignTimelineMarkup()}`,'journal');const page=historyPageBeforeCampaignTimeline();return page.replace('<div class="history-list">',`${campaignReportArchiveMarkup()}<div class="history-list">`);};
campaignMomentPage=function(){if(!supabaseConfigured||!authSession)return shell(`${heading('JORNADA 2027','Entre para continuar.','Sua Carta do Dia ficará vinculada à sua Jornada.')}<div class="center-actions"><a class="btn primary" href="/login">Entrar e tirar minha Carta do Dia ${icon('arrow')}</a></div>`,'campaign');if(campaignMomentError)return shell(`${heading('CARTA DO DIA','Não foi possível abrir agora.',campaignMomentError)}<div class="center-actions"><button class="btn primary" type="button" data-action="retry-campaign-moment">Tentar novamente ${icon('arrow')}</button></div><a class="text-link campaign-back" href="#campaign">Voltar à Jornada 2027 ${icon('arrow')}</a>`,'campaign');return shell(`${heading('CARTA DO DIA','Sua carta está chegando.','Estamos preparando sua Carta do Dia.')}<section class="journey-status"><span class="loading-orbit">✦</span><p>Um instante de escuta.</p></section><a class="text-link campaign-back" href="#campaign">Voltar à Jornada 2027 ${icon('arrow')}</a>`,'campaign');};
function openCampaignPreviewMoment(day){const existing=state.readings.find(reading=>reading.spread==='daily'&&reading.campaignSlug===campaignConfig.slug&&localDate(new Date(reading.date))===day);if(existing){navigate(`reading/${existing.id}`);return;}const card=drawCards(mvpCards,1)[0];draw={spread:'daily',question:'',cards:[card.id],orientations:drawOrientations(1),revealed:[],campaignSlug:campaignConfig.slug,date:new Date(`${day}T12:00:00-03:00`).toISOString()};savePending();navigate('draw');}
async function openCampaignMoment(){if(internalCampaignPreview()&&internalCampaignPreviewDay()){openCampaignPreviewMoment(internalCampaignPreviewDay());return;}if(campaignMomentLaunchInProgress||!supabaseConfigured||!authSession)return;campaignMomentLaunchInProgress=true;campaignMomentError='';try{if(!campaignParticipant||campaignParticipant.status!=='active'){const enrolled=await ensureCampaignEnrollment();if(!enrolled)throw Error(campaignEnrollmentError||'campaign_enrollment_unavailable');}const today=localDate(),existing=state.readings.find(reading=>reading.spread==='daily'&&reading.campaignSlug===campaignConfig.slug&&localDate(new Date(reading.date))===today);if(existing){campaignMomentLaunchInProgress=false;navigate(`reading/${existing.id}`);return;}const existingToday=state.readings.find(reading=>reading.spread==='daily'&&localDate(new Date(reading.date))===today);if(existingToday?.remoteSessionId){const {error}=await tagReadingCampaign(existingToday.remoteSessionId,campaignConfig.slug);if(error)throw error;existingToday.campaignSlug=campaignConfig.slug;commit();campaignMomentLaunchInProgress=false;navigate(`reading/${existingToday.id}`);return;}draw={spread:'daily',question:'',cards:null,revealed:[],serverPending:true,campaignSlug:campaignConfig.slug};navigate('draw');await startServerReading();}catch(error){const code=error?.code||error?.message||'campaign_moment_failed';console.error('[Tarot Ori] Falha ao abrir a Carta do Dia.',{code:error?.code,message:error?.message,details:error?.details});campaignMomentLaunchInProgress=false;campaignMomentError='Não foi possível preparar sua Carta do Dia. Tente novamente em instantes.';render();}finally{campaignMomentLaunchInProgress=false;}}
app.addEventListener('click',event=>{if(!event.target.closest('[data-action="retry-campaign-enrollment"]'))return;event.preventDefault();event.stopImmediatePropagation();campaignEnrollmentError='';render();void ensureCampaignEnrollment().then(()=>render());},true);
app.addEventListener('click',event=>{if(!event.target.closest('[data-action="retry-campaign-moment"]'))return;event.preventDefault();event.stopImmediatePropagation();void openCampaignMoment();},true);
const renderBeforeCampaignMomentAutoStart=render;
render=function(){const output=renderBeforeCampaignMomentAutoStart();const parts=route().split('?')[0].split('/');if(parts[0]==='campaign'&&parts[1]==='moment'&&authSession&&!campaignMomentError)queueMicrotask(()=>void openCampaignMoment());return output;};
app.addEventListener('click',event=>{const button=event.target.closest('[data-action="campaign-preview-day"]');if(!button||!internalCampaignPreview())return;event.preventDefault();const url=new URL(location.href);url.searchParams.set('campaign-preview-day',button.dataset.value);history.pushState({},'',`${url.pathname}${url.search}${url.hash}`);render();});
const originalCampaignClosingPage=campaignClosingPage;
campaignClosingPage=function(){if(campaignPhase(campaignConfig)!=='closing')return shell(`${heading('JORNADA 2027','A tiragem de encerramento ainda não está disponível.','Ela será liberada nos dias 30 e 31/12.')}<div class="center-actions"><a class="btn outline" href="#campaign">Voltar à Jornada ${icon('arrow')}</a></div>`,'campaign');return originalCampaignClosingPage();};
render();
app.addEventListener('submit',e=>{const f=e.target;if(f.id!=='auth-form')return;e.preventDefault();e.stopImmediatePropagation();if(authStage==='confirmation')return;const data=new FormData(f);const email=String(data.get('email')||'').trim();if(authStage==='email'){if(!email){authError='Digite um e-mail válido.';render();return;}requestAuthCode(email);return;}const token=String(data.get('token')||'').replace(/\s/g,'');if(!/^\d{8}$/.test(token)){authError='Digite os 8 dígitos do código recebido por e-mail.';render();return;}confirmAuthCode(token);},true);
app.addEventListener('submit',e=>{
  const form=e.target;
  if(form.id!=='auth-form'||authStage!=='sent')return;
  e.preventDefault();
  e.stopImmediatePropagation();
  const token=String(new FormData(form).get('token')||'').replace(/\s/g,'');
  if(token){if(!/^\d{8}$/.test(token)){authError='Digite os 8 dígitos do código recebido por e-mail.';render();return;}confirmAuthCode(token);return;}
  continueAfterEmailConfirmation();
},true);
app.addEventListener('click',e=>{const b=e.target.closest('[data-action]');if(!b)return;const action=b.dataset.action;if(action==='auth-open'){authStage='email';authEmail='';authError='';navigate('auth');}else if(action==='auth-back'){authStage='email';authEmail='';authError='';if(isLoginEntry())window.location.assign('/');else navigate('welcome');}else if(action==='auth-edit-email'){authStage='email';authError='';render();}else if(action==='auth-resend'){requestAuthCode(authEmail);}else if(action==='logout'){logoutAccount();}else if(action==='delete-account'){confirmDialog('Excluir sua conta agora?','Sua conta, tiragens salvas, Diário, Primeira Escuta e dados da Jornada serão removidos. Essa ação não pode ser desfeita.',()=>{void deleteAccount();},'Excluir definitivamente');}});
app.addEventListener('submit',e=>{const f=e.target;if(f.id!=='auth-form')return;e.preventDefault();const data=new FormData(f);const email=String(data.get('email')||'').trim();if(authStage==='email'){if(!email){authError='Digite um e-mail válido.';render();return;}requestAuthCode(email);}else{const token=String(data.get('token')||'').replace(/\s/g,'');if(!token){authError='Digite o código recebido ou clique no link de confirmação enviado por e-mail.';render();return;}if(!/^\d{8}$/.test(token)){authError='Digite os 8 dígitos do código recebido por e-mail.';render();return;}confirmAuthCode(token);}});
app.addEventListener('submit',e=>{const f=e.target;if(!['profile-form','name-form'].includes(f.id))return;const data=new FormData(f);syncProfileName(String(data.get('name')||'').trim());});
app.addEventListener('click',e=>{
  const button=e.target.closest('[data-action="mood"],[data-action="favorite"],[data-action="daily"]');
  if(!button)return;
  queueMicrotask(()=>void syncPersonalStateRemote());
},true);
app.addEventListener('submit',e=>{if(e.target.id!=='draw-form'||!supabaseConfigured||!authSession)return;e.preventDefault();e.stopImmediatePropagation();const data=new FormData(e.target);draw.question=String(data.get('question')||'').trim();startServerReading();},true);
app.addEventListener('click',e=>{const b=e.target.closest('[data-action]');if(!b)return;const action=b.dataset.action;if(action==='reveal'&&draw?.serverSessionId){e.preventDefault();e.stopImmediatePropagation();revealServerPosition(Number(b.dataset.index));}else if((action==='daily'||action==='campaign-moment')&&supabaseConfigured&&authSession){e.preventDefault();e.stopImmediatePropagation();draw={spread:'daily',question:'',cards:null,revealed:[],serverPending:true,campaignSlug:action==='campaign-moment'?campaignConfig.slug:null};navigate('draw');startServerReading();}},true);
app.addEventListener('submit',async e=>{
  if(e.target.id!=='reading-note-form')return;
  e.preventDefault();
  e.stopImmediatePropagation();
  await saveReadingNoteForm(e.target);
},true);
async function saveDiaryForm(form){
  const data=new FormData(form);
  const query=new URLSearchParams(location.search.slice(1));
  const draft=entryDraft||{id:form.dataset.id,title:'',body:'',type:'reflexao',reading:query.get('reading')||undefined,campaignSlug:query.get('campaign')||undefined};
  const title=String(data.get('title')||'').trim();
  const body=String(data.get('body')||'').trim();
  if(!title||!body){toast('Escreva um título e algumas palavras para guardar.');return;}
  const id=form.dataset.id==='new'?uid():form.dataset.id;
  const previous=state.entries.find(item=>item.id===id);
  const simulatedCampaignDay=internalCampaignPreview()&&draft.campaignSlug===campaignConfig.slug?internalCampaignPreviewDay():null;
  const occurredAt=previous?.date||(simulatedCampaignDay?new Date(`${simulatedCampaignDay}T12:00:00-03:00`).toISOString():new Date().toISOString());
  const entry={...draft,id,title,body,type:String(data.get('type')||'reflexao'),date:occurredAt,updatedAt:new Date().toISOString(),remoteId:previous?.remoteId,remoteVersion:previous?.remoteVersion,campaignSlug:draft.campaignSlug||null};
  if(previous)state.entries=state.entries.map(item=>item.id===id?entry:item);else state.entries.unshift(entry);
  commit();
  entryDraft=null;
  savePending();
  if(!simulatedCampaignDay)await syncDiaryEntry(entry);
  toast('Suas palavras foram guardadas.');
  navigate('journal');
}
app.addEventListener('submit',async e=>{
  if(e.target.id!=='entry-form'||!supabaseConfigured||!authSession)return;
  e.preventDefault();
  e.stopImmediatePropagation();
  await saveDiaryForm(e.target);
},true);
const hydrateAccountOriginal=hydrateAccount;
hydrateAccount=async function(){await hydrateAccountOriginal();try{billingState=await fetchBillingStatus();billingStateError=false;billingCancelRequested=false;}catch{billingStateError=true;}finally{billingStateLoaded=true;}};
if(supabaseConfigured){void (async()=>{await hydrateCampaignConfig();const authCallback=isSupabaseAuthCallbackUrl();const {data,error}=await getCurrentSession();authSession=data?.session||null;authReady=true;if(authSession){await hydrateAccount();await hydrateServerReading();}if(authCallback&&!authSession){authError='Este link de confirmação expirou ou já foi usado. Informe seu e-mail para receber um novo link.';history.replaceState({},'',routeTarget('auth'));render();}else if(authSession&&authCallback){history.replaceState({},'',routeTarget(afterLoginRoute()));render();}else{const requested=currentPathRoute().split('?')[0];if(authSession&&(!hasExplicitAppRoute()||(isLoginEntry()&&requested==='auth')))navigate(afterLoginRoute());else render();}subscribeToAuthChanges((_event,session)=>{const incomingUserId=session?.user?.id;if(campaignReportsUserId&&campaignReportsUserId!==incomingUserId){campaignReport=null;campaignReports=[];campaignReportAccess=null;campaignReportLoaded=false;campaignReportsUserId=null;clearTimeout(campaignReportPollTimer);}authSession=session;authReady=true;if(session&&currentPathRoute().split('?')[0]==='auth'){void hydrateAccount().then(()=>{listenStep=-2;navigate(afterLoginRoute());});return;}if(!session&&isProtectedRoute(currentPathRoute()))navigate('auth');else render();}).catch(()=>{});})().catch(()=>{authReady=true;authSession=null;render();});}
app.addEventListener('submit',e=>{if(e.target.id!=='entry-form'||!supabaseConfigured||!authSession)return;e.preventDefault();e.stopImmediatePropagation();const f=e.target,data=new FormData(f);const title=String(data.get('title')||'').trim(),body=String(data.get('body')||'').trim();if(!title||!body){toast('Escreva um título e algumas palavras para guardar.');return;}const id=f.dataset.id==='new'?uid():f.dataset.id;const previous=state.entries.find(x=>x.id===id);const entry={...entryDraft,id,title,body,type:String(data.get('type')),date:previous?.date||new Date().toISOString(),updatedAt:new Date().toISOString(),remoteId:previous?.remoteId,remoteVersion:previous?.remoteVersion,campaignSlug:entryDraft.campaignSlug||null};if(previous)state.entries=state.entries.map(x=>x.id===id?entry:x);else state.entries.unshift(entry);const saved=commit();entryDraft=null;savePending();navigate('journal');void syncDiaryEntry(entry);if(saved)toast('Suas palavras foram guardadas.');},true);
app.addEventListener('click',e=>{const b=e.target.closest('[data-action]');if(!b||b.dataset.action!=='delete-entry'||!supabaseConfigured||!authSession)return;e.preventDefault();e.stopImmediatePropagation();const value=b.dataset.value;confirmDialog('Excluir este registro?','Estas palavras serão apagadas deste navegador. Essa ação não pode ser desfeita.',()=>{const removed=state.entries.find(x=>x.id===value);state.entries=state.entries.filter(x=>x.id!==value);commit();void removeRemoteDiaryEntry(removed);navigate('journal');},'Excluir registro');},true);
app.addEventListener('click',e=>{const b=e.target.closest('[data-action="export-account"]');if(!b)return;e.preventDefault();e.stopImmediatePropagation();void downloadAccountExport();},true);
function instantCardsMarkup(spread){return draw.cards.map((id,index)=>{const card=byId[id],reversed=draw.orientations?.[index]==='reversed';return `<article class="reveal-item revealed"><span class="eyebrow">${esc(spread.positions[index])}</span><div class="reveal-card revealed"><img class="${reversed?'is-reversed':''}" src="${card.image}" alt="${esc(card.name)}${reversed?' — carta invertida':''}"></div><h3>${esc(card.name)}</h3><p class="eyebrow">${reversed?'INVERTIDA':'DIREITA'}</p></article>`;}).join('');}
function instantCardsPage(spread){return shell(`<a href="#read" class="text-link back-link">${icon('back')} Tiragens</a>${heading('UM ENCONTRO, NO SEU TEMPO',draw.question?esc(draw.question):'Observe o que ressoa em você.','As cartas da sua tiragem.')}<div class="reveal-grid count-${spread.count}">${instantCardsMarkup(spread)}</div><div class="center-actions">${btn('Ler e guardar minha tiragem '+icon('arrow'),'finish-draw')}</div>`,'read');}
const drawPageBeforeInstantReveal=drawPage;
drawPage=function(){const spread=draw&&allSpreads.find(item=>item.id===draw.spread);if(draw&&!draw.serverSessionId&&!draw.serverPending&&Array.isArray(draw.cards))return instantCardsPage(spread);return drawPageBeforeInstantReveal();};
const serverDrawPageBeforeInstantReveal=serverDrawPage;
serverDrawPage=function(spread){if(draw.campaignSlug===campaignConfig.slug&&draw.spread==='daily'&&!draw.serverPending)return serverDrawPageBeforeInstantReveal(spread);if(draw.serverPending&&!draw.serverSessionId)return serverDrawPageBeforeInstantReveal(spread);if(readingBusy)return shell(`<a href="#read" class="text-link back-link">${icon('back')} Tiragens</a>${heading('UM ENCONTRO, NO SEU TEMPO','Preparando sua leitura.','As cartas estão sendo organizadas para você.')}<div class="empty-state">${icon('spark')}<p>Aguarde um instante.</p></div>`,'read');const cards=serverRevealedCards(spread);if(draw.revealed.length>=spread.count)return shell(`<a href="#read" class="text-link back-link">${icon('back')} Tiragens</a>${heading('LEITURA PRONTA','Observe o que ficou deste encontro.','Você pode ler e guardar esta tiragem no seu tempo.')}<div class="reveal-grid count-${spread.count}">${cards}</div>${readingError?`<p class="auth-error" role="alert">${esc(readingError)}</p>`:''}<div class="center-actions">${btn('Ler e guardar minha tiragem '+icon('arrow'),'finish-draw')}</div>`,'read');return shell(`<a href="#read" class="text-link back-link">${icon('back')} Tiragens</a>${heading('UM ENCONTRO, NO SEU TEMPO','Revelando sua leitura.','As cartas restantes estão sendo organizadas.')}<div class="reveal-grid count-${Math.max(1,draw.revealed.length)}">${cards}</div>${readingError?`<p class="auth-error" role="alert">${esc(readingError)}</p><div class="center-actions">${btn('Continuar leitura '+icon('arrow'),'retry-reading')}</div>`:''}`,'read');};
app.addEventListener('click',e=>{const button=e.target.closest('[data-action="retry-reading"]');if(!button)return;e.preventDefault();e.stopImmediatePropagation();void startServerReading();},true);
app.addEventListener('submit',e=>{if(e.target.id!=='draw-form'||(supabaseConfigured&&authSession))return;e.preventDefault();e.stopImmediatePropagation();const data=new FormData(e.target);draw.question=String(data.get('question')||'').trim();draw.cards=drawCards(mvpCards,allSpreads.find(spread=>spread.id===draw.spread).count).map(card=>card.id);draw.orientations=drawOrientations(draw.cards.length);draw.revealed=draw.cards.map((_,index)=>index);savePending();render();window.scrollTo(0,0);},true);

// A written question explicitly requests a private, card grounded AI synthesis when the reading is saved.
const readingInterpretationPolls=new Set();
function readingInterpretationMarkupLegacy(reading){
  if(!reading.remoteSessionId)return '';
  const status=reading.interpretationStatus||'not_requested';
  if(status==='not_requested')return '';
  if(status==='completed'&&reading.interpretation){const result=reading.interpretation;return `<section class="reading-interpretation"><p class="eyebrow">SUA LEITURA</p><h2>${reading.question?'O que as cartas conversam com o que você trouxe':'O que aparece no encontro entre suas cartas e registros'}</h2><div class="reading-narrative"><p>${esc(result.summary||'')}</p>${result.connections?.map(item=>`<p>${esc(item)}</p>`).join('')||''}</div><div class="reflection"><span class="eyebrow">PARA CONTINUAR</span><h3>${esc(result.reflection_question||'')}</h3></div><p class="practice">${icon('leaf')} ${esc(result.practice||'')}</p>${result.limitations?`<p class="quiet-note">${esc(result.limitations)}</p>`:''}</section>`;}
  return '';
}
function readingInterpretationMarkup(reading){
  if(!reading.remoteSessionId)return '';
  const status=reading.interpretationStatus||'not_requested';
  if(status==='not_requested'||status!=='completed'||!reading.interpretation)return '';
  const result=reading.interpretation;
  const spread=allSpreads.find(item=>item.id===reading.spread);
  const cardReadings=Array.isArray(result.card_readings)?result.card_readings:[];
  const positionsMarkup=cardReadings.map((item,index)=>{
    const positionLabel=spread?.positions?.[index]||`Carta ${index+1}`;
    const card=byId[reading.cards?.[index]];
    return `<article class="interpretation-position"><p class="eyebrow">${String(index+1).padStart(2,'0')} · ${esc(positionLabel)}</p>${card?`<h3>${esc(card.name)}</h3>`:''}<p>${esc(item.interpretation||'')}</p></article>`;
  }).join('');
  const synthesis=result.synthesis?`<div class="interpretation-synthesis"><p class="eyebrow">LEITURA INTEGRADA</p><div class="interpretation-synthesis-copy">${String(result.synthesis).split(/\n\s*\n/).map(paragraph=>`<p>${esc(paragraph)}</p>`).join('')}</div></div>`:'';
  const legacyMarkup=!cardReadings.length?`<div class="reading-narrative"><p>${esc(result.summary||'')}</p>${result.connections?.map(item=>`<p>${esc(item)}</p>`).join('')||''}</div>`:'';
  const reflection=result.reflection_question?`<div class="reflection"><span class="eyebrow">PARA CONTINUAR</span><h3>${esc(result.reflection_question)}</h3></div>`:'';
  const support=result.support_message?`<p class="interpretation-support">${icon('leaf')}<span>${esc(result.support_message)}</span></p>`:'';
  const practice=result.practice?`<p class="practice">${icon('leaf')} ${esc(result.practice)}</p>`:'';
  const title=reading.question?'O que as cartas conversam com o que você trouxe':'O que aparece no encontro entre suas cartas e registros';
  return `<section class="reading-interpretation"><p class="eyebrow">SUA LEITURA</p><h2>${title}</h2>${synthesis}${legacyMarkup}${positionsMarkup?`<div class="interpretation-card-notes"><p class="eyebrow">AS CARTAS NESTA LEITURA</p>${positionsMarkup}</div>`:''}${reflection}${support}${practice}${result.limitations?`<p class="quiet-note">${esc(result.limitations)}</p>`:''}</section>`;
}
async function pollReadingInterpretation(reading){
  const sessionId=reading?.remoteSessionId,userId=authSession?.user?.id;
  if(!sessionId||readingInterpretationPolls.has(sessionId)||!userId)return;
  readingInterpretationPolls.add(sessionId);
  try{
    await pollReadingStatus({
      getStatus:()=>getReadingInterpretationStatus(sessionId),
      getFull:()=>getReadingSession(sessionId),
      isActive:()=>authSession?.user?.id===userId&&route().split('?')[0]===`reading/${reading.id}`,
      apply(row){
        const current=state.readings.find(item=>item.remoteSessionId===sessionId);
        if(!current)return;
        const changed=current.interpretationStatus!==row.interpretation_status;
        current.interpretationStatus=row.interpretation_status||'not_requested';
        if(Object.hasOwn(row,'interpretation'))current.interpretation=row.interpretation||null;
        commit();
        if(changed||row.interpretation)render();
      }
    });
  }catch(error){console.warn('[Tarot Ori] Reading status temporarily unavailable.',{code:error?.code});}
  finally{readingInterpretationPolls.delete(sessionId);}
}

const readingPageBeforeAiInterpretation=readingPage;
let readingAwaitingAiSessionId=null;
function readingPreparingPage(){return shell(`${heading('SUA TIRAGEM','Sua leitura está sendo preparada.','Assim que estiver pronta, você poderá ver as cartas em diálogo com o que trouxe.')}<section class="journey-status reading-preparing" aria-live="polite"><span class="loading-orbit">✦</span><p>Um momento de escuta.</p><small>Você pode voltar depois; sua leitura continuará sendo preparada.</small></section>`,'read');}
readingPage=function(id){
  const reading=state.readings.find(item=>item.id===id);
  if(!reading?.remoteSessionId)return readingPageBeforeAiInterpretation(id);
  if(reading.remoteSessionId===readingAwaitingAiSessionId&&(reading.interpretationStatus||'not_requested')==='not_requested')return readingPreparingPage();
  if(['pending','processing'].includes(reading.interpretationStatus)){
    void pollReadingInterpretation(reading);
    return readingPreparingPage();
  }
  if(reading.interpretationStatus==='failed')return shell(`${heading('SUA TIRAGEM','Sua leitura ainda não ficou pronta.','Suas cartas continuam guardadas. Você pode tentar prepará-la novamente.')}<div class="center-actions"><button class="btn primary" data-action="retry-reading-interpretation" data-session-id="${esc(reading.remoteSessionId)}">Tentar novamente ${icon('arrow')}</button><a class="btn outline" href="#read">Voltar às tiragens</a></div>`,'read');
  const html=readingPageBeforeAiInterpretation(id);
  return html.replace('<section class="note-panel">',`${readingInterpretationMarkup(reading)}<section class="note-panel">`);
};
const drawPageBeforeAiDisclosure=drawPage;
function campaignDailyPreviewDrawPage(spread){return shell(`<a href="#campaign" class="text-link back-link">${icon('back')} Voltar à Jornada</a>${heading('CARTA DO DIA','Sua carta está chegando.','Reserve um instante para revelar a carta que acompanha este dia.') }<div class="reveal-grid count-1"><div class="reveal-item"><span class="eyebrow">CARTA DO DIA</span><button class="reveal-card" data-action="reveal" data-index="0" aria-label="Revelar Carta do Dia"><img src="/assets/card-back.webp" alt="Carta virada"></button><h3>Uma escuta espera por você</h3></div></div><div class="center-actions">${btn('Revelar minha carta '+icon('spark'),'reveal','primary','data-index="0"')}</div>`,'campaign');}
drawPage=function(){
  if(draw?.campaignSlug===campaignConfig.slug&&draw.spread==='daily'&&!draw.serverSessionId&&Array.isArray(draw.cards))return campaignDailyPreviewDrawPage(allSpreads.find(item=>item.id==='daily'));
  let html=drawPageBeforeAiDisclosure();
  if(html.includes('<form id="draw-form"')){
    const authorized=state.aiConsent.granted&&state.aiConsent.includeDiary;
    const contextNotice=authorized
      ? '<aside class="reading-context-notice is-authorized"><p class="eyebrow">AUTORIZAÇÃO ATIVA</p><p>Você autorizou o uso de reflexões e intuições elegíveis do seu Diário para contextualizar tiragens guardadas. A pergunta escrita aqui também orienta esta leitura.</p><a class="text-link" href="#profile">Revisar autorização '+icon('arrow')+'</a></aside>'
      : '<aside class="reading-context-notice"><p class="eyebrow">SOBRE O CONTEXTO DESTA LEITURA</p><p>A pergunta escrita aqui orienta esta leitura. Reflexões e intuições do seu Diário só serão usadas se você autorizar nas preferências. Sem essa autorização, a leitura considera as cartas e a pergunta que você escrever.</p><a class="text-link" href="#profile">Ver e configurar autorização '+icon('arrow')+'</a></aside>';
    html=html.replace('<button class="btn primary wide" type="submit">',`${contextNotice}<button class="btn primary wide" type="submit">`);
  }
  return html;
};
app.addEventListener('click',event=>{const button=event.target.closest('[data-action="reveal"]');if(!button||draw?.campaignSlug!==campaignConfig.slug||draw.spread!=='daily'||draw.serverSessionId)return;event.preventDefault();event.stopImmediatePropagation();draw.revealed=[0];savePending();void saveDraw();},true);
const saveDrawBeforeAiContext=saveDraw;
saveDraw=async function(){
  const sessionId=draw?.serverSessionId;
  const expectsAi=Boolean(sessionId&&authSession);
  if(expectsAi)readingAwaitingAiSessionId=sessionId;
  try{
    await saveDrawBeforeAiContext();
    const readingId=draw?.saved;
    const reading=state.readings.find(item=>item.id===readingId);
    if(!reading?.remoteSessionId||!authSession)return;
    if(expectsAi){reading.interpretationStatus='pending';commit();}
    const {data,error}=await getReadingSession(reading.remoteSessionId);
    if(error)throw error;
    const row=firstRow(data);
    if(!row){if(expectsAi){reading.interpretationStatus='pending';commit();void pollReadingInterpretation(reading);}return;}
    reading.interpretationStatus=expectsAi&&row.interpretation_status==='not_requested'?'pending':row.interpretation_status||'not_requested';
    reading.interpretation=row.interpretation||null;
    commit();
    if(route()===`reading/${reading.id}`)render();
    if(['pending','processing'].includes(reading.interpretationStatus))void pollReadingInterpretation(reading);
  }catch{const reading=state.readings.find(item=>item.remoteSessionId===sessionId);if(reading&&expectsAi){reading.interpretationStatus='pending';commit();if(route()===`reading/${reading.id}`){render();void pollReadingInterpretation(reading);}}}
  finally{if(readingAwaitingAiSessionId===sessionId)readingAwaitingAiSessionId=null;}
};
const addAiConsentPanelBeforeReadingContext=addAiConsentPanel;
addAiConsentPanel=function(){
  addAiConsentPanelBeforeReadingContext();
  const panel=document.querySelector('#ai-consent-panel');
  const description=panel?.querySelector(':scope > p:not(.eyebrow)');
  if(panel){
    const eyebrow=panel.querySelector(':scope > .eyebrow');
    const title=panel.querySelector(':scope > h2');
    const grantedOption=panel.querySelector('input[name="granted"]')?.closest('label');
    const grantedTitle=grantedOption?.querySelector('strong');
    const grantedHelp=grantedOption?.querySelector('small');
    if(eyebrow)eyebrow.textContent='LEITURAS E JORNADA';
    if(title)title.textContent='Autorizações para usar seus registros';
    if(description)description.textContent='A autorização principal permite fazer leituras da Jornada. Separadamente, você escolhe se reflexões e intuições do Diário podem contextualizar futuras tiragens guardadas. Você pode alterar essas escolhas quando quiser.';
    if(grantedTitle)grantedTitle.textContent='Permitir leituras da Jornada';
    if(grantedHelp)grantedHelp.textContent='Necessária para enviar perguntas à Jornada e escolher registros como contexto.';
  }
  const diaryOption=panel?.querySelector('input[name="includeDiary"]')?.closest('label')?.querySelector('small');
  if(diaryOption)diaryOption.textContent='Quando a autorização principal está ativa, esses registros podem contextualizar tiragens guardadas, mesmo sem pergunta.';
};
addAiConsentPanel();

const readingInterpretationRetries=new Set();
document.addEventListener('click',async event=>{
  const button=event.target.closest('[data-action="retry-reading-interpretation"]');
  if(!button)return;
  event.preventDefault();
  event.stopImmediatePropagation();
  const sessionId=button.dataset.sessionId;
  const reading=state.readings.find(item=>item.remoteSessionId===sessionId);
  if(!reading||readingInterpretationRetries.has(sessionId))return;
  readingInterpretationRetries.add(sessionId);
  reading.interpretationStatus='pending';
  render();
  try{
    const {data,error}=await setReadingSaved(sessionId,true);
    if(error)throw error;
    const row=firstRow(data);
    if(!row)throw Error('reading_interpretation_retry_not_started');
    reading.interpretationStatus=row.interpretation_status||'pending';
    reading.interpretation=row.interpretation||null;
    commit();
    render();
    if(['pending','processing'].includes(reading.interpretationStatus))void pollReadingInterpretation(reading);
  }catch{
    reading.interpretationStatus='failed';
    render();
    toast('Não foi possível preparar sua leitura agora.');
  }finally{readingInterpretationRetries.delete(sessionId);}
},true);

let journeyPromptDraft='';
let journeyResumeBusy=false;
const journeySelectedSourceIds=new Set();
const retryingJourneyQuestionIds=new Set();
app.addEventListener('click',async event=>{
  const button=event.target.closest('[data-action="retry-journey-question"]');
  if(!button)return;
  event.preventDefault();
  event.stopImmediatePropagation();
  const question=journeyQuestion;
  if(!question||question.status!=='failed'||!question.prompt||!question.sourceIds?.length||retryingJourneyQuestionIds.has(question.id))return;
  retryingJourneyQuestionIds.add(question.id);
  journeyBusy=true;
  render();
  try{
    const {data,error}=await admitJourneyQuestion(question.prompt,question.sourceIds,uid(),question.campaign_slug||null);
    if(error)throw error;
    const row=firstRow(data);
    if(!row?.question_id)throw Error('question_retry_not_created');
    journeyQuestion={...question,id:row.question_id,status:row.status,prompt:question.prompt,answer:null,savedEntryId:null,created_at:new Date().toISOString()};
    journeyBusy=false;
    navigate(`journey/${row.question_id}`);
    void loadJourneyQuestion(row.question_id);
  }catch(error){
    journeyBusy=false;
    console.error('[Tarot Ori] Falha ao tentar novamente a pergunta da Jornada.',{code:error?.code,message:error?.message,details:error?.details,hint:error?.hint});
    toast(readableJourneyAdmissionError(error));
    render();
  }finally{retryingJourneyQuestionIds.delete(question.id);}
},true);
function journeyLocalDay(){const dateParts=Object.fromEntries(new Intl.DateTimeFormat('en-GB',{timeZone:'America/Sao_Paulo',year:'numeric',month:'2-digit',day:'2-digit'}).formatToParts(new Date()).map(part=>[part.type,part.value]));return `${dateParts.year}-${dateParts.month}-${dateParts.day}`;}
async function resumeTodaysJourneyQuestion(){if(journeyResumeBusy||!authSession||!billingStateLoaded||billingStateError||!hasActiveOriPlus())return;journeyResumeBusy=true;try{const {data:reservation,error:reservationError}=await getLatestJourneyQuotaReservation(journeyLocalDay());if(reservationError)throw reservationError;if(!reservation||!['reserved','consumed'].includes(reservation.status))return;const {data:question,error}=await getJourneyQuestion(reservation.question_id);if(error)throw error;if(!question)return;journeyQuestion=question;journeyPromptDraft='';journeyError='';navigate(`journey/${question.id}`);if(['pending','processing'].includes(question.status))void loadJourneyQuestion(question.id);}catch(error){console.error('[Tarot Ori] Não foi possível recuperar a pergunta de hoje.',{code:error?.code,message:error?.message});}finally{journeyResumeBusy=false;}}
function readableJourneyAdmissionError(error){
  const message=String(error?.message||error?.details||error?.code||'');
  if(appBasePath()==='/trinca'){
    const code=String(error?.code||'');
    const detail=String(error?.message||error?.details||'Falha sem mensagem do servidor.').replace(/\s+/g,' ').slice(0,140);
    return `Falha técnica da Jornada${code?` (${code})`:''}: ${detail}`;
  }
  if(message.includes('entitlement_required')||message.includes('P0010'))return 'As leituras da Jornada fazem parte do Ori+. Consulte os planos no seu Perfil para continuar.';
  if(message.includes('consent_required')||message.includes('P0004'))return 'Ative a autorização da Jornada no Perfil para continuar.';
  if(message.includes('quota_reserved')||message.includes('P0006'))return 'Você já iniciou uma leitura da Jornada hoje. Aguarde a resposta ou volte a ela depois.';
  if(message.includes('source_not_allowed')||message.includes('P0005'))return 'Um dos registros selecionados não está mais disponível. Atualize a página e tente novamente.';
  if(message.includes('campaign_participant_required')||message.includes('P0009'))return 'Entre na Jornada 2027 antes de enviar uma pergunta.';
  if(message.includes('campaign_not_active')||message.includes('P0008'))return 'A Jornada 2027 não está aberta neste momento.';
  return 'Não foi possível iniciar sua leitura agora. Sua pergunta foi mantida; tente novamente.';
}
function refreshJourneySourceControls(){
  const form=app.querySelector('#journey-question-form');
  if(!form){journeySelectedSourceIds.clear();return;}
  const options=[...form.querySelectorAll('input[name="source"]')];
  const available=new Set(options.map(option=>option.value));
  journeySelectedSourceIds.forEach(id=>{if(!available.has(id))journeySelectedSourceIds.delete(id);});
  options.forEach(option=>{option.checked=journeySelectedSourceIds.has(option.value);});
  const selected=options.filter(option=>option.checked).length;
  const counter=form.querySelector('.journey-source-header>span');
  if(counter){counter.classList.add('journey-source-count');counter.setAttribute('aria-live','polite');const label=`${selected}/4 selecionados · até 4`;if(counter.textContent!==label)counter.textContent=label;}
  options.forEach(option=>{option.disabled=selected>=4&&!option.checked;});
}
const journeySourceObserver=new MutationObserver(refreshJourneySourceControls);
journeySourceObserver.observe(app,{childList:true,subtree:true});
app.addEventListener('change',event=>{if(!event.target.matches('#journey-question-form input[name="source"]'))return;const form=event.target.form;form.querySelectorAll('input[name="source"]').forEach(option=>option.checked?journeySelectedSourceIds.add(option.value):journeySelectedSourceIds.delete(option.value));refreshJourneySourceControls();});
document.addEventListener('submit',event=>{if(event.target.id!=='journey-question-form')return;event.target.querySelectorAll('input[name="source"]').forEach(option=>{option.checked=journeySelectedSourceIds.has(option.value);});},true);
refreshJourneySourceControls();
function campaignExtractDiv(html,className){const start=html.indexOf(`<div class="${className}">`);if(start<0)return '';const tags=/<\/?div\b[^>]*>/gi;tags.lastIndex=start;let depth=0,match;while((match=tags.exec(html))){if(match[0].startsWith('</'))depth--;else depth++;if(depth===0)return html.slice(start,tags.lastIndex);}return '';}
function campaignIntentionPage(){
  const phase=campaignPhase(campaignConfig),joined=Boolean(internalCampaignPreview()||campaignParticipant?.status==='active'||state.campaign.slug===campaignConfig.slug);
  if(!joined||!['analysis','closing','retention'].includes(phase))return shell(`${heading('JORNADA 2027','Sua intenção estará disponível em breve.','Ela será aberta quando começar a etapa de preparação para 2027.')}<div class="center-actions"><a class="btn outline" href="#campaign">Voltar à Jornada ${icon('arrow')}</a></div>`,'campaign');
  return shell(`<section class="campaign-intention-page"><a class="text-link" href="#campaign">${icon('back')} Voltar à Jornada 2027</a><p class="eyebrow">INTENÇÕES PARA 2027</p><h1>O que você quer cultivar em 2027?</h1><p class="subtitle">Não precisa ser uma meta nem prever o futuro. É algo que você quer levar consigo e observar ao longo do novo ciclo.</p><div class="campaign-intention-card">${campaignIntentionFormMarkup()}<p class="quiet-note">Sua intenção fica guardada na Jornada e no seu Diário. Você pode voltar para reler ou atualizar quando quiser.</p></div></section>`,'campaign');
}
function campaignDashboardMarkup(){
  const phase=campaignPhase(campaignConfig),preview=internalCampaignPreview();
  let source=stagedCampaignPageForActivation();
  source=source.replace(/<form id="campaign-intention-form"[\s\S]*?<\/form>/g,'');
  source=source.replace('De 20 a 25/12, registre sua Carta do Dia e suas palavras.','Tire a Carta do Dia e guarde suas palavras. A leitura começa após três cartas.');
  if(phase==='retention'&&!campaignParticipant&&!state.campaign.slug)source=source.replace(/<form id="campaign-join-form"[\s\S]*?<\/form>/,'<p class="campaign-analysis-gate">A etapa de entrada terminou em 31/12. A leitura da Jornada agora faz parte da oferta oficial do Ori+.</p><a class="btn primary" href="#profile">Conhecer o Ori+ '+icon('arrow')+'</a>');
  if(campaignActivationLimited())source=source.replace('href="#home">Carta do Dia','href="#campaign/moment">Carta do Dia').replace(/<a class="btn outline" href="#campaign\/moment">Carta do Dia[\s\S]*?<\/a>/,'').replace(/<a class="text-link campaign-back" href="#home">[\s\S]*?<\/a>/,'');
  const section=source.match(/<section class="campaign-entry">([\s\S]*?)<\/section>/)?.[1]||'';
  const eyebrow=section.match(/<p class="eyebrow">[\s\S]*?<\/p>/)?.[0]||'';
  const title=section.match(/<h1>[\s\S]*?<\/h1>/)?.[0]||'';
  let actions=campaignExtractDiv(section,'center-actions');
  const joined=Boolean(internalCampaignPreview()||campaignParticipant?.status==='active'||state.campaign.slug===campaignConfig.slug);
  if(phase==='activation'&&joined)actions=`<div class="center-actions"><a class="btn primary" href="#campaign/moment">Tirar minha Carta do Dia ${icon('arrow')}</a></div>`;
  else if(authSession&&!joined&&['activation','analysis','closing','retention'].includes(phase))actions=`<section class="journey-status"><span class="loading-orbit">✦</span><p>${campaignEnrollmentError?'Não foi possível concluir sua entrada na Jornada.':'Preparando sua Jornada.'}</p>${campaignEnrollmentError?`<button class="btn outline" type="button" data-action="retry-campaign-enrollment">Tentar novamente ${icon('arrow')}</button>`:''}</section>`;
  const tools=joined?campaignExtractDiv(section,'campaign-tools'):'';
  const back=section.match(/<a class="text-link campaign-back"[\s\S]*?<\/a>/)?.[0]||'';
  const name=String(state.profile.name||'').trim();
  const greetingText=`Que bom ter você aqui${name?`, ${esc(name)}`:''}.`;
  const descriptions={draft:'Em breve, este espaço vai acompanhar sua passagem de ciclo.',prelaunch:'Nos próximos dias, o Ori te convida a olhar para o que viveu e escolher o que deseja cultivar em 2027.',activation:'Uma carta por dia e um espaço para guardar o que você vive e sente.',analysis:'Suas cartas e registros começam a compor uma leitura da sua história.',closing:'Um momento para acolher os aprendizados de 2026 e escolher uma direção para 2027.',retention:'Continue observando o que se repete, o que mudou e o que pede atenção.',ended:'Tudo o que você guardou continua acessível no seu Diário.'};
  const stages=[['20 A 25 DE DEZEMBRO','Perceber o agora','Uma carta por dia e um espaço para guardar o que você vive e sente.',phase==='activation'],['A PARTIR DE 22 DE DEZEMBRO','Reconhecer conexões','Depois de guardar três Cartas do Dia, sua leitura da Jornada fica disponível. Cada pessoa acessa no seu próprio tempo.',phase==='analysis'],['30 E 31 DE DEZEMBRO','Fechar o ciclo','Tiragens especiais para acolher os aprendizados de 2026.',phase==='closing'],['1º DE JANEIRO','O Ori por inteiro','A experiência completa do Tarot Ori fica disponível, com todas as funcionalidades.',phase==='retention']];
  const timeline=stages.map(([date,label,description,current],index)=>`<li class="${current?'is-current':''} ${index===stages.length-1?'is-milestone':''}"><span class="campaign-stage-symbol" aria-hidden="true">${icon(['sun','spark','cards','leaf'][index])}</span><div><time>${date}</time><h3>${label}</h3><p>${description}</p>${current?'<span class="campaign-stage-status">Disponível nesta etapa</span>':''}</div></li>`).join('');
  const timelineTitle=preview==='analysis'?'O caminho da sua Jornada':'O caminho até 2027';
  const intentionText=String(campaignParticipant?.intention||'').trim();
  const intentionAction=joined&&['analysis','closing','retention'].includes(phase)?`<div class="campaign-intention-home campaign-path-heading"><p class="eyebrow">INTENÇÕES PARA 2027</p><h2 class="campaign-intention-home-copy">${intentionText?'Sua intenção para 2027 está guardada.':'O que você quer cultivar no novo ano?'}</h2><a class="btn outline campaign-intention-home-link" href="#campaign/intention">${intentionText?'Ver ou editar minha intenção':'Registrar minha intenção'} ${icon('arrow')}</a></div>`:'';
  let html=shell(`<section class="campaign-entry campaign-dashboard"><div class="campaign-dashboard-hero"><div class="campaign-dashboard-copy"><p class="campaign-greeting">${greetingText}</p>${eyebrow}${title}<p class="campaign-lede">${descriptions[phase]||'Um espaço para olhar com mais cuidado para o que você vive.'}</p><p class="campaign-launch-note">A experiência de fim de ano segue até 31/12. Tudo o que você guardar continuará no seu Diário.</p><div class="campaign-dashboard-actions">${actions}${tools}</div></div><div class="campaign-dashboard-art" aria-label="Cartas do Oráculo Ori"><span class="campaign-art-orbit"></span><img class="campaign-art-card campaign-art-card-back" src="/assets/card-back.webp" alt="Verso de uma carta do Oráculo Ori"><img class="campaign-art-card campaign-art-card-front" src="/assets/card-back.webp" alt=""><span class="campaign-art-caption">ORÁCULO ORI · CARTAS AUTORAIS</span></div></div><section class="campaign-intention-section">${intentionAction}</section><section class="campaign-path"><div class="campaign-path-heading"><p class="eyebrow">SUA JORNADA</p><h2>${timelineTitle}</h2><p>Um dia de cada vez. Cada carta, uma nova perspectiva.</p></div><ol class="campaign-path-list">${timeline}</ol></section><p class="campaign-path-footnote">O Ori é um espaço de autoconhecimento. Sua jornada acontece no seu ritmo.</p>${back}</section>`,'campaign');
  const greeting=name?`Que bom ter você aqui, ${esc(name)}.`:'Que bom ter você aqui.';
  html=html.replace(/<p class="campaign-greeting">[\s\S]*?<\/p>/,`<p class="campaign-greeting">${greeting}</p>`)
    .replace(/<p class="eyebrow">[\s\S]*?<\/p>/,'<p class="eyebrow">ACESSO ANTECIPADO</p>')
    .replace(/<h1>[\s\S]*?<\/h1>/,'<h1>Antes de um novo ano, <em>um encontro com você.</em></h1>')
    .replace(/<p class="campaign-lede">[\s\S]*?<\/p>/,'<p class="campaign-lede">Nos próximos dias, o Ori te convida a olhar para o que viveu, reconhecer seus aprendizados e descobrir o que deseja cultivar em 2027.</p>')
    .replace(/<p class="campaign-launch-note">[\s\S]*?<\/p>/,'<p class="campaign-launch-note">Você está conhecendo um pedacinho do Ori. <strong>Em 1º de janeiro, a experiência completa do Tarot Ori será liberada.</strong></p>')
    .replace('</p><div class="campaign-dashboard-actions">','</p><p class="campaign-daily-note">☼ Tudo começa com uma carta por dia.</p><div class="campaign-dashboard-actions">')
    .replace('Abrir Carta do Dia','Tirar minha Carta do Dia');
  const showIntentionNudge=['analysis','closing'].includes(phase)&&joined&&!intentionText&&!campaignIntentionNudgeDismissed&&!currentPathRoute().startsWith('campaign/intention');
  if(showIntentionNudge){
    const dialog=`<div class="campaign-intention-scrim" data-action="campaign-intention-dismiss" role="presentation"><section class="campaign-intention-dialog" role="dialog" aria-modal="true" aria-labelledby="campaign-intention-dialog-title"><button class="campaign-intention-close" type="button" data-action="campaign-intention-dismiss" aria-label="Fechar">×</button><p class="eyebrow">INTENÇÕES PARA 2027</p><h2 id="campaign-intention-dialog-title">O que você quer cultivar em 2027?</h2><p>Escreva uma palavra, uma frase ou um jeito de viver o novo ano.</p><div class="campaign-intention-dialog-actions"><button class="btn primary" type="button" data-action="campaign-intention-register">Registrar minha intenção ${icon('arrow')}</button><details class="campaign-intention-disclosure"><summary>Saiba mais</summary><div class="campaign-intention-more"><p>Uma intenção não precisa ser uma meta nem uma promessa. Ela pode ser um jeito de se relacionar com o que vier: com mais presença, coragem, descanso ou curiosidade.</p><p>Ela fica guardada junto das cartas e reflexões da sua jornada, e você pode voltar a ela quando quiser.</p></div></details></div></section></div>`;
    html=html.replace('</main>',`${dialog}</main>`);
  }
  return html;
}
campaignPage=campaignDashboardMarkup;
app.addEventListener('click',event=>{
  const dismiss=event.target.closest('.campaign-intention-close');
  if(dismiss||event.target.matches('.campaign-intention-scrim')){
    event.preventDefault();
    campaignIntentionNudgeDismissed=true;
    document.querySelector('.campaign-intention-scrim')?.remove();
    return;
  }
  const register=event.target.closest('[data-action="campaign-intention-register"]');
  if(register){event.preventDefault();navigate('campaign/intention');}
});
const readingPageWithoutCampaignLibraryLink=readingPage;
readingPage=function(id){
  const html=readingPageWithoutCampaignLibraryLink(id);
  const reading=state.readings.find(item=>item.id===id);
  if(!campaignModeActive()||!reading||reading.campaignSlug!==campaignConfig.slug)return html;
  return html.replace(/<a href="#card\/[^\"]+" class="text-link">Conhecer esta carta[\s\S]*?<\/a>/,'');
};
render();

app.addEventListener('click',event=>{if(!event.target.closest('[data-action="refresh-benefits"]'))return;event.preventDefault();oriReportLoaded=false;void refreshBenefits(true);},true);
document.addEventListener('submit',event=>{
 if(event.target.id!=='draw-form'||campaignModeActive()||!authSession||draw?.serverSessionId)return;
 const item=benefitsState().items?.find(i=>i.productCode==='spread:'+draw?.spread);
 if(!item?.access?.allowed){event.preventDefault();event.stopImmediatePropagation();toast('Confira a disponibilidade desta tiragem antes de continuar.');void refreshBenefits(true);}
},true);
