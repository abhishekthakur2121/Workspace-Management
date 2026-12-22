// Tagging people in task descriptions and updates.
//
// Text is stored with each tag as @[Name](userId). The name is the one shown
// when the person was tagged; screens show the person's current name, found by
// id, and fall back to the stored one. In the editor a tag reads as "@Name"
// and the ids are kept alongside (toEditable / toStored).

export type Mention = { id: string; name: string };
export type Segment = { kind: "text"; text: string } | { kind: "mention"; id: string; name: string };

const TOKEN = /@\[([^\]\n]{1,100})\]\(([A-Za-z0-9_-]{1,64})\)/g;

// Characters that would break the token are left out of the stored name.
export const mentionName = (name: string) =>
  name
    .replace(/[[\]\n\r]/g, "")
    .trim()
    .slice(0, 100) || "someone";

export const mentionToken = (m: Mention) => `@[${mentionName(m.name)}](${m.id})`;

export function splitMentions(text: string): Segment[] {
  const out: Segment[] = [];
  let last = 0;
  for (const m of text.matchAll(TOKEN)) {
    if (m.index > last) out.push({ kind: "text", text: text.slice(last, m.index) });
    out.push({ kind: "mention", name: m[1], id: m[2] });
    last = m.index + m[0].length;
  }
  if (last < text.length) out.push({ kind: "text", text: text.slice(last) });
  return out;
}

// The ids tagged in a text, each once, in order of appearance.
export function mentionedIds(text: string | null | undefined): string[] {
  if (!text) return [];
  return [...new Set([...text.matchAll(TOKEN)].map((m) => m[2]))];
}

// The text with tags written as "@Name" (for snippets, search and connected apps).
export function plainText(text: string, nameOf?: (id: string) => string | undefined) {
  return text.replace(TOKEN, (_, name: string, id: string) => `@${nameOf?.(id) ?? name}`);
}

// Stored text → what the editor shows, plus the people tagged in it.
export function toEditable(stored: string | null | undefined, nameOf?: (id: string) => string | undefined) {
  const mentions: Mention[] = [];
  const text = (stored ?? "").replace(TOKEN, (_, stored: string, id: string) => {
    const name = mentionName(nameOf?.(id) ?? stored);
    if (!mentions.some((m) => m.id === id && m.name === name)) mentions.push({ id, name });
    return `@${name}`;
  });
  return { text, mentions };
}

const escape = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

// Editor text → stored text: every "@Name" still present for a tagged person
// becomes their token. A tag the person edited away stays as typed. Longer
// names are matched first, so "@Ana Lopez" wins over "@Ana".
export function toStored(text: string, mentions: Mention[]) {
  const byName = new Map<string, Mention>();
  for (const m of mentions) byName.set(mentionName(m.name), m);
  if (!byName.size) return text;
  const names = [...byName.keys()].sort((a, b) => b.length - a.length).map(escape);
  const pattern = new RegExp(`(^|[^\\p{L}\\p{N}_@\\]])@(${names.join("|")})(?![\\p{L}\\p{N}_])`, "gu");
  return text.replace(pattern, (_, before: string, name: string) => `${before}${mentionToken(byName.get(name)!)}`);
}
