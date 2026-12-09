// Everyday Hawaiian spelling for the game's text: the ʻokina stays, the kahakō (the line over a vowel) goes —
// "Waikiki", "Lanaʻi", "Tutu". The data files and the code's own text are already written this way; this catches names
// that arrive from elsewhere (the road names packed in the map data) and old saves that stored place names with them.
// A player's own name is theirs and is never passed through here.
const MAP = { 'Ā': 'A', 'ā': 'a', 'Ē': 'E', 'ē': 'e', 'Ī': 'I', 'ī': 'i', 'Ō': 'O', 'ō': 'o', 'Ū': 'U', 'ū': 'u', '̄': '' };
const HAS = /[ĀāĒēĪīŌōŪū̄]/;
const ALL = /[ĀāĒēĪīŌōŪū̄]/g;

export function plain(s) {
  return typeof s === 'string' && HAS.test(s) ? s.replace(ALL, (c) => MAP[c]) : s;
}

// every string in a parsed JSON value, keys included (in place; returns the value)
export function plainDeep(v) {
  if (typeof v === 'string') return plain(v);
  if (Array.isArray(v)) { for (let i = 0; i < v.length; i++) if (typeof v[i] !== 'number') v[i] = plainDeep(v[i]); return v; }
  if (v && typeof v === 'object' && Object.getPrototypeOf(v) === Object.prototype) {
    for (const k of Object.keys(v)) {
      const nk = plain(k), val = plainDeep(v[k]);
      if (nk === k) v[k] = val;
      else { delete v[k]; if (!(nk in v)) v[nk] = val; }
    }
  }
  return v;
}
