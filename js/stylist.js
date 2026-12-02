// Stage 3: daily outfit suggestions, built on this device by the outfit engine
// (js/local/engine.js). The chat narrows the pool with quick taps or short text.
import { localSuggest } from './local/engine.js';

function check(ids, excluded, items) {
  const pick = items.filter((i) => ids.includes(i.id));
  const has = (c) => pick.some((i) => i.tags.category === c);
  return has('onepiece') || ((has('upper') || has('outerwear')) && has('lower'));
}

// Runs one turn. `session` is mutated and returned.
// userText: what the user typed or tapped (empty on the first call).
export async function stylistTurn(session, { items, weather, style, quiz, history, userText = '' }) {
  session.excluded = session.excluded || [];
  session.refs = Object.fromEntries(items.map((it, n) => ['i' + (n + 1), it.id]));
  const pool = items.filter((i) => !session.excluded.includes(i.id));
  const out = localSuggest({ session, items: pool, refs: session.refs, userText, weather, history, style, quiz });
  for (const r of out.poolExclude || []) {
    const id = session.refs[r];
    if (id && !(session.kept || []).includes(id) && !session.excluded.includes(id)) session.excluded.push(id);
  }

  session.log = session.log || [];
  if (userText) session.log.push({ who: 'me', text: userText });
  if (out.mode === 'question' && !session.asked) {
    session.asked = true;
    session.question = { text: out.question, options: (out.options || []).slice(0, 4) };
    session.log.push({ who: 'claude', text: [out.message, out.question].filter(Boolean).join(' ') });
    return session;
  }
  session.question = null;
  const ids = [...new Set((out.outfit.items || []).map((r) => session.refs[r]).filter(Boolean))].filter((id) => !session.excluded.includes(id));
  if (!ids.length || !check(ids, session.excluded, items)) throw new Error(out.message || 'Not enough pieces left for an outfit. Reset the pool or add more items.');
  session.outfit = { itemIds: ids, title: out.outfit.title, reason: out.outfit.reason, tip: out.outfit.tip };
  session.kept = (session.kept || []).filter((id) => ids.includes(id));
  if (out.message) session.log.push({ who: 'claude', text: out.message });
  return session;
}
