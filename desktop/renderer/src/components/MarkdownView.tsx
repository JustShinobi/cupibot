import type { ReactNode } from "react";

interface MarkdownViewProps {
  markdown: string;
}

function renderInline(text: string): ReactNode[] {
  const parts = text.split(/(\*\*[^*]+\*\*|`[^`]+`)/g);

  return parts.map((part, index) => {
    if (part.startsWith("**") && part.endsWith("**") && part.length > 4) {
      return <strong key={index}>{part.slice(2, -2)}</strong>;
    }

    if (part.startsWith("`") && part.endsWith("`") && part.length > 2) {
      return <code key={index}>{part.slice(1, -1)}</code>;
    }

    return part;
  });
}

export function MarkdownView({ markdown }: MarkdownViewProps) {
  const lines = markdown.replace(/\r\n/g, "\n").split("\n");
  const blocks: ReactNode[] = [];
  let listItems: string[] = [];
  let ordered = false;
  let codeLines: string[] | null = null;

  const flushList = (keyPrefix: number) => {
    if (listItems.length === 0) {
      return;
    }

    const items = listItems.map((item, idx) => (
      <li key={idx}>{renderInline(item)}</li>
    ));
    blocks.push(
      ordered
        ? <ol key={`list-${keyPrefix}`}>{items}</ol>
        : <ul key={`list-${keyPrefix}`}>{items}</ul>,
    );
    listItems = [];
  };

  lines.forEach((rawLine, index) => {
    const trimmed = rawLine.trim();

    if (trimmed.startsWith("```")) {
      flushList(index);

      if (codeLines === null) {
        codeLines = [];
      } else {
        blocks.push(
          <pre key={`code-${index}`} className="md-code">
            <code>{codeLines.join("\n")}</code>
          </pre>,
        );
        codeLines = null;
      }

      return;
    }

    if (codeLines !== null) {
      codeLines.push(rawLine);

      return;
    }

    if (!trimmed) {
      flushList(index);

      return;
    }

    if (/^---+$/.test(trimmed)) {
      flushList(index);
      blocks.push(<hr key={`hr-${index}`} />);

      return;
    }

    const headingMatch = /^(#{1,4})\s+(.+)$/.exec(trimmed);

    if (headingMatch) {
      flushList(index);
      const depth = headingMatch[1].length;
      const content = renderInline(headingMatch[2]);

      if (depth === 1) blocks.push(<h2 key={`h-${index}`}>{content}</h2>);
      else if (depth === 2) blocks.push(<h3 key={`h-${index}`}>{content}</h3>);
      else blocks.push(<h4 key={`h-${index}`}>{content}</h4>);

      return;
    }

    const bulletMatch = /^[-*]\s+(.+)$/.exec(trimmed);

    if (bulletMatch) {
      if (listItems.length > 0 && ordered) {
        flushList(index);
      }
      ordered = false;
      listItems.push(bulletMatch[1]);

      return;
    }

    const orderedMatch = /^\d+\.\s+(.+)$/.exec(trimmed);

    if (orderedMatch) {
      if (listItems.length > 0 && !ordered) {
        flushList(index);
      }
      ordered = true;
      listItems.push(orderedMatch[1]);

      return;
    }

    flushList(index);
    blocks.push(<p key={`p-${index}`}>{renderInline(trimmed)}</p>);
  });

  flushList(lines.length);

  if (codeLines && (codeLines as string[]).length > 0) {
    blocks.push(
      <pre key="code-tail" className="md-code">
        <code>{(codeLines as string[]).join("\n")}</code>
      </pre>,
    );
  }

  return <div className="md-prose">{blocks}</div>;
}
