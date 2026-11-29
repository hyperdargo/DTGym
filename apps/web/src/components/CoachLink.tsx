import { Link } from 'react-router-dom';

/** Contextual entry to the AI Coach with a prefilled question. */
export function CoachLink({ question, label = 'Ask AI Coach' }: { readonly question: string; readonly label?: string }) {
  return (
    <Link className="btn" to={`/coach?q=${encodeURIComponent(question)}`}>
      ✦ {label}
    </Link>
  );
}
