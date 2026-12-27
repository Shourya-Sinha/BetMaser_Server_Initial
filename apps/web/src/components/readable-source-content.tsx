import type { SourceBlock, SourceContent } from "@/lib/types";

function plainTextBlocks(content: string): SourceBlock[] {
  const blocks: SourceBlock[] = [];
  const lines = content.split(/\r?\n/);
  let paragraph: string[] = [];

  const flushParagraph = () => {
    if (!paragraph.length) return;
    blocks.push({ kind: "paragraph", text: paragraph.join(" ") });
    paragraph = [];
  };

  for (let index = 0; index < lines.length; index += 1) {
    const line = lines[index].trim();
    if (!line) {
      flushParagraph();
      continue;
    }

    const heading = line.match(/^(#{1,6})\s+(.+)$/);
    if (heading) {
      flushParagraph();
      blocks.push({ kind: "heading", level: heading[1].length, text: heading[2].trim() });
      continue;
    }

    const listItem = line.match(/^[-*+]\s+(.+)$/);
    if (listItem) {
      flushParagraph();
      const items = [listItem[1].trim()];
      while (index + 1 < lines.length) {
        const next = lines[index + 1].trim().match(/^[-*+]\s+(.+)$/);
        if (!next) break;
        items.push(next[1].trim());
        index += 1;
      }
      blocks.push({ kind: "list", items });
      continue;
    }

    paragraph.push(line);
  }
  flushParagraph();

  return blocks.length ? blocks : [{ kind: "paragraph", text: content.trim() }];
}

function ReaderBlock({ block }: { block: SourceBlock }) {
  if (block.kind === "heading") {
    const Heading = block.level && block.level >= 4 ? "h4" : "h3";
    return (
      <Heading
        data-reader-block="heading"
        className={block.level && block.level >= 4
          ? "pt-2 text-base font-semibold leading-6 text-ink"
          : "pt-3 text-xl font-semibold leading-7 tracking-tight text-ink"}
      >
        {block.text}
      </Heading>
    );
  }

  if (block.kind === "list") {
    if (!block.items?.length) return null;
    return (
      <ul data-reader-block="list" className="list-disc space-y-2 pl-5 text-sm leading-6 text-ink marker:text-accent">
        {block.items.map((item, index) => <li key={`${item}-${index}`}>{item}</li>)}
      </ul>
    );
  }

  if (block.kind === "quote") {
    return (
      <blockquote data-reader-block="quote" className="border-l-2 border-accent/40 pl-4 text-sm italic leading-7 text-muted">
        {block.text}
      </blockquote>
    );
  }

  return <p data-reader-block="paragraph" className="whitespace-pre-line text-[15px] leading-7 text-ink">{block.text}</p>;
}

export function ReadableSourceContent({ content }: { content: SourceContent }) {
  const blocks = content.blocks?.length ? content.blocks : plainTextBlocks(content.content);
  return (
    <article aria-label="Readable source article" className="mx-auto max-w-3xl">
      <div className="space-y-5">
        {blocks.map((block, index) => (
          <ReaderBlock key={`${block.kind}-${index}`} block={block} />
        ))}
      </div>
    </article>
  );
}
