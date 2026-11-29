/** Navigation slots from the platform spec whose modules were outside this phase (sections 23–33). */
export function NotBuiltPage({ title }: { title: string }) {
  return (
    <>
      <h1>{title}</h1>
      <div className="card">
        <p>This module is part of the core platform spec and has not been built yet.</p>
        <p className="muted small">This phase covered the AI coach, model management, YouTube media and music features.</p>
      </div>
    </>
  );
}
