// Stage 3: daily outfit suggestions as a short chat with Claude.
// Context = weather + style profile + quiz + wardrobe + outfit history.
// Body measurements and photos are never sent; only item tags (text).
import { askJSON } from './claude.js';
import { weatherText } from './weather.js';
import { isMock, mockSuggest } from './mock.js';
import { itemScores } from './log.js';

const SCHEMA = {
  type: 'object',
  additionalProperties: false,
  required: ['mode', 'message', 'question', 'options', 'outfit', 'poolExclude'],
  properties: {
    mode: { type: 'string', enum: ['outfit', 'question'], description: 'outfit = suggest now (default); question = you truly need one answer first' },
    message: { type: 'string', description: 'One or two short, friendly sentences to the user. No lists.' },
    question: { type: 'string', description: 'Only when mode is question: one short question. Otherwise empty.' },
    options: { type: 'array', description: 'Only when mode is question: 2 to 4 short tap-able answers. Otherwise empty.', items: { type: 'string' } },
    outfit: {
      type: 'object', additionalProperties: false, required: ['items', 'title', 'reason', 'tip'],
      properties: {
        items: { type: 'array', description: 'Item refs like "i4" from the wardrobe list. Empty when asking a question.', items: { type: 'string' } },
        title: { type: 'string', description: '2 to 5 word name for the look' },
        reason: { type: 'string', description: 'One sentence: why this works for today (weather, style, variety)' },
        tip: { type: 'string', description: 'One short styling tip, or empty' },
      },
    },
    poolExclude: { type: 'array', description: 'Refs to drop from today\'s pool because of what the user said (e.g. "no jeans" -> all jeans). Empty if none.', items: { type: 'string' } },
  },
};

const SYSTEM = `You are a personal stylist inside a wardrobe app. Each day you pick one outfit from the user's own wardrobe.
Rules:
- Use only item refs from the wardrobe list, and never refs the user removed from today's pool.
- A complete outfit has either (one upper or two layered uppers) + one lower, or one onepiece. Add shoes if the wardrobe has any. Add outerwear when it is cold (feels below about 15°C), windy or rainy and outerwear exists. Accessories are optional.
- Dress for the whole day: check morning, afternoon and evening temperatures and rain.
- Match the style profile and palette. Respect what the user says in chat over the profile.
- Learn from history: avoid repeating pieces worn in the last 2 to 3 days when there are alternatives, and bring back pieces that have not been worn in a while.
- Ratings matter most: build on pieces and combos from thumbs-up outfits, never repeat a thumbs-down combo, and use pieces that are mostly in disliked outfits only when there is no good alternative.
- Default to suggesting an outfit right away. Ask a question (mode "question") only if the right outfit truly depends on something you cannot infer, for example the wardrobe clearly splits between formal and casual and nothing tells you what today needs. Never ask more than one question per day, and never ask if the user already told you.
- When the user narrows things down ("no jeans", "something warmer", "not that top"), put every matching ref into poolExclude and suggest a new outfit at once.
- Keep pieces the user said to keep. Keep every text short and warm. Never comment on the user's body.`;

const ago = (date) => Math.round((new Date(new Date().toLocaleDateString('en-CA')) - new Date(date)) / 86400000);

// Build the compact wardrobe/context text and a ref -> item id map.
export function buildContext({ items, weather, style, quiz, history }) {
  const refs = {};
  const byId = {};
  const lastWorn = {};
  const wornCount = {};
  const scores = itemScores(history);
  for (const o of history) {
    for (const id of o.itemIds) {
      wornCount[id] = (wornCount[id] || 0) + 1;
      if (!lastWorn[id] || o.date > lastWorn[id]) lastWorn[id] = o.date;
    }
  }
  const lines = items.map((it, n) => {
    const ref = 'i' + (n + 1);
    refs[ref] = it.id; byId[it.id] = ref;
    const t = it.tags;
    const worn = (wornCount[it.id] || it.wornCount || 0);
    const last = lastWorn[it.id] ? `, last worn ${ago(lastWorn[it.id])}d ago` : '';
    const sc = scores[it.id];
    const liked = sc ? `, in ${sc.up} liked / ${sc.down} disliked outfits` : '';
    return `${ref} | ${t.name} | ${t.category}, ${t.type || '?'} | ${(t.colors || []).map((c) => c.name || c.hex).join(', ')} | ${t.pattern} | ${(t.seasons || []).join(',') || 'any season'} | ${(t.styles || []).join(',')} | warmth ${t.warmth}/5 | worn ${worn}x${last}${liked}`;
  });
  const hist = history.filter((o) => (o.itemIds || []).length).slice(0, 21).map((o) => {
    const pieces = o.itemIds.map((id) => byId[id] || 'removed item').join(', ');
    const r = o.rating === 1 ? ' | rated thumbs up' : o.rating === -1 ? ' | rated thumbs down' : '';
    const w = o.status === 'worn' ? ' | worn (confirmed from photo)' : ' | planned';
    return `${o.date}: ${pieces}${w}${r}`;
  });
  const d = new Date();
  const styleText = style ? [
    `Summary: ${style.summary}`,
    `Keywords: ${style.keywords.join(', ')}`,
    `Mix: ${style.styleMix.map((m) => `${m.style} ${m.percent}%`).join(', ')}`,
    `Palette: ${style.palette.map((c) => c.name).join(', ')}`,
    style.fits.length ? `Fits: ${style.fits.join('; ')}` : '',
    style.avoid.length ? `Usually not them: ${style.avoid.join('; ')}` : '',
    `Formality ${style.formality}/5, boldness ${style.boldness}/5`,
  ].filter(Boolean).join('\n') : 'No style profile yet. Go for clean, versatile combinations.';
  const quizText = quiz && Object.keys(quiz).length ? Object.entries(quiz).map(([k, v]) => `${k}: ${v}`).join('; ') : 'none';

  const text = `TODAY: ${d.toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })}
WEATHER: ${weatherText(weather)}

STYLE PROFILE:
${styleText}
Quiz answers: ${quizText}

WARDROBE (ref | name | category, type | colors | pattern | seasons | styles | warmth | wear history):
${lines.join('\n')}

OUTFIT HISTORY (newest first):
${hist.length ? hist.join('\n') : 'No history yet.'}`;
  return { text, refs };
}

function check(out, refs, excluded, items) {
  const ids = [...new Set((out.outfit.items || []).filter((r) => refs[r]).map((r) => refs[r]))].filter((id) => !excluded.includes(id));
  const pick = items.filter((i) => ids.includes(i.id));
  const has = (c) => pick.some((i) => i.tags.category === c);
  const problems = [];
  if (!(has('onepiece') || (has('upper') || has('outerwear')) && has('lower'))) problems.push('it needs a top and a bottom, or a onepiece');
  if (!has('shoes') && items.some((i) => i.tags.category === 'shoes' && !excluded.includes(i.id))) problems.push('add shoes');
  return { ids, problems };
}

// Runs one turn. `session` is mutated and returned.
// userText: what the user typed or tapped (empty on the first call).
export async function stylistTurn(session, { items, weather, style, quiz, history, userText = '' }) {
  session.excluded = session.excluded || [];
  if (!session.messages || !session.messages.length) {
    const { text, refs } = buildContext({ items, weather, style, quiz, history });
    session.refs = refs;
    session.messages = [{
      role: 'user',
      content: [
        { type: 'text', text, cache_control: { type: 'ephemeral' } },
        { type: 'text', text: userText || 'Suggest my outfit for today.' },
      ],
    }];
  } else {
    const ref = Object.fromEntries(Object.entries(session.refs).map(([r, id]) => [id, r]));
    const kept = (session.kept || []).map((id) => ref[id]).filter(Boolean);
    const gone = (session.excluded || []).map((id) => ref[id]).filter(Boolean);
    const notes = [];
    if (kept.length) notes.push(`Keep: ${kept.join(', ')}.`);
    if (gone.length) notes.push(`Removed from today's pool: ${gone.join(', ')}.`);
    session.messages.push({ role: 'user', content: `${userText}${notes.length ? '\n(' + notes.join(' ') + ')' : ''}` });
  }

  const pool = items.filter((i) => !(session.excluded || []).includes(i.id));
  let out;
  for (let attempt = 0; attempt < 2; attempt++) {
    out = isMock()
      ? await mockSuggest({ session, items: pool, refs: session.refs, userText, weather, history })
      : await askJSON({ system: SYSTEM, schema: SCHEMA, messages: session.messages, maxTokens: 2000, effort: session.messages.length > 1 ? 'low' : 'medium' });
    session.messages.push({ role: 'assistant', content: JSON.stringify(out) });
    // Narrow the pool first, then validate what is left.
    for (const r of out.poolExclude || []) {
      const id = session.refs[r];
      if (id && !(session.kept || []).includes(id) && !session.excluded.includes(id)) session.excluded.push(id);
    }
    if (out.mode === 'question' && out.question && !session.asked) break;
    const { ids, problems } = check(out, session.refs, session.excluded, items);
    out.ids = ids;
    if (!problems.length) break;
    if (attempt === 0) {
      session.messages.push({ role: 'user', content: `That outfit can't work: ${problems.join('; ')}. Use only refs still in the pool and try again.` });
    }
  }

  session.log = session.log || [];
  if (userText) session.log.push({ who: 'me', text: userText });
  if (out.mode === 'question' && out.question && !session.asked) {
    session.asked = true;
    session.question = { text: out.question, options: (out.options || []).slice(0, 4) };
    session.log.push({ who: 'claude', text: [out.message, out.question].filter(Boolean).join(' ') });
  } else {
    session.question = null;
    if (!out.ids || !out.ids.length) throw new Error('Claude could not build an outfit from your wardrobe. Try again or add more items.');
    session.outfit = { itemIds: out.ids, title: out.outfit.title, reason: out.outfit.reason, tip: out.outfit.tip };
    session.kept = (session.kept || []).filter((id) => out.ids.includes(id));
    if (out.message) session.log.push({ who: 'claude', text: out.message });
  }
  return session;
}
