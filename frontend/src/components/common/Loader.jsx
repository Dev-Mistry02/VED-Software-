export default function Loader({ label = "Loading…" }) {
  return (
    <span className="button-loading" role="status" aria-live="polite">
      <span className="spinner" aria-hidden="true" />
      {label}
    </span>
  );
}
