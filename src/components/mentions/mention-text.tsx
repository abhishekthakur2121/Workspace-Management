import { splitMentions } from "@/lib/mentions";

export type MentionPerson = { id: string; name: string | null; email: string; active?: boolean };

// Stored text as people read it: tags as highlighted names (the person's
// current name when known) and plain URLs as links. No HTML is ever rendered.
export function MentionText({ text, people }: { text: string; people?: MentionPerson[] }) {
  return (
    <>
      {splitMentions(text).map((s, i) => {
        if (s.kind === "text") return <Linkified key={i} text={s.text} />;
        const person = people?.find((p) => p.id === s.id);
        return (
          <span key={i} title={person?.email} className="rounded bg-primary/10 px-1 font-medium whitespace-nowrap text-primary">
            @{person ? (person.name ?? person.email) : s.name}
          </span>
        );
      })}
    </>
  );
}

function Linkified({ text }: { text: string }) {
  const parts = text.split(/(https?:\/\/[^\s<]+)/g);
  return (
    <>
      {parts.map((part, i) =>
        /^https?:\/\//.test(part) ? (
          <a key={i} href={part} target="_blank" rel="noopener noreferrer" className="text-primary underline-offset-2 hover:underline">
            {part}
          </a>
        ) : (
          part
        ),
      )}
    </>
  );
}
