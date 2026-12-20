// Spoken voice choice (v1.0.3, D-037). Pure functions over the list that
// speechSynthesis.getVoices() returns, so they can be tested without a browser.
// iOS names its better voices "Ava (Enhanced)" / "Zoe (Premium)" and puts the
// quality in the voiceURI too (com.apple.voice.enhanced.en-US.Ava). The novelty
// voices (Albert, Bad News, Bells...) and the Eloquence voices (Eddy, Flo...)
// are the robotic ones, so they go last.

export const isEnglish = (v) => /^en([-_]|$)/i.test(v?.lang || '');

// 3 = Premium, 2 = Enhanced, 1 = ordinary, 0 = novelty / Eloquence.
export function voiceQuality(v) {
  const s = `${v?.name || ''} ${v?.voiceURI || ''}`.toLowerCase();
  if (/premium/.test(s)) return 3;
  if (/enhanced/.test(s)) return 2;
  if (/com\.apple\.speech\.synthesis\.voice\.|com\.apple\.eloquence\./.test(s)) return 0;
  return 1;
}

export const QUALITY_LABEL = { 3: 'Premium', 2: 'Enhanced', 1: '', 0: '' };

// English voices, best first: quality, then US English, then the system default, then name.
export function rankVoices(voices) {
  const seen = new Set();
  return [...(voices || [])]
    .filter((v) => v && isEnglish(v) && v.voiceURI && !seen.has(v.voiceURI) && seen.add(v.voiceURI))
    .sort((a, b) => voiceQuality(b) - voiceQuality(a)
      || Number(/^en[-_]us$/i.test(b.lang)) - Number(/^en[-_]us$/i.test(a.lang))
      || Number(!!b.default) - Number(!!a.default)
      || String(a.name).localeCompare(String(b.name)));
}

// The saved voice if the phone still has it, otherwise the best English voice (or null).
export function pickVoice(voices, savedUri) {
  const ranked = rankVoices(voices);
  return (savedUri && ranked.find((v) => v.voiceURI === savedUri)) || ranked[0] || null;
}

// "Ava (Enhanced) · en-US": adds the quality only if the name doesn't already say it.
export function voiceLabel(v) {
  const q = QUALITY_LABEL[voiceQuality(v)];
  const name = q && !new RegExp(q, 'i').test(v.name) ? `${v.name} (${q})` : v.name;
  return `${name} · ${v.lang}`;
}

export const cleanVoice = (x) => (typeof x === 'string' && x.length > 0 && x.length < 300 ? x : null);
