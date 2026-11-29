import ReactMarkdown from 'react-markdown';

/** Renders coach markdown. Raw HTML is not rendered (react-markdown default), so AI text can't inject markup. */
export function Markdown({ text }: { readonly text: string }) {
  return (
    <div className="md">
      <ReactMarkdown
        components={{ a: ({ href, children }) => <a href={href} target="_blank" rel="noopener noreferrer">{children}</a> }}
      >
        {text}
      </ReactMarkdown>
    </div>
  );
}
