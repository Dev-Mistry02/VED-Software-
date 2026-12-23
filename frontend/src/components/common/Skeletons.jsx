export function SkeletonRows({ rows = 4, className = "" }) {
  return (
    <div className={`app-skeleton-list ${className}`.trim()} aria-hidden="true">
      {Array.from({ length: rows }, (_, index) => (
        <div className="app-skeleton-list-row" key={index}>
          <span className="app-skeleton-block app-skeleton-avatar" />
          <div className="app-skeleton-list-copy">
            <span className="app-skeleton-block app-skeleton-line app-skeleton-primary-line" />
            <span className="app-skeleton-block app-skeleton-line app-skeleton-secondary-line" />
          </div>
          <span className="app-skeleton-block app-skeleton-line app-skeleton-end-line" />
        </div>
      ))}
    </div>
  );
}

export function SkeletonTableRows({ rows = 6, columns = 7 }) {
  return Array.from({ length: rows }, (_, rowIndex) => (
    <tr className="app-skeleton-table-row" key={rowIndex} aria-hidden="true">
      {Array.from({ length: columns }, (_, columnIndex) => (
        <td key={columnIndex}><span className="app-skeleton-block app-skeleton-line" /></td>
      ))}
    </tr>
  ));
}

export function SkeletonChart({ className = "" }) {
  return <div className={`app-skeleton-block app-skeleton-chart ${className}`.trim()} aria-hidden="true" />;
}
