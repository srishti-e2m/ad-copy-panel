export const defaults = { query: "", view: "all", brand: "any", minimum: "", sort: "rank" };

// Older deployments may still return only the two component scores.
export function overall(row) {
  return row.overall_score ?? (row.customer.score + row.brand.score) / 2;
}

const viewChecks = {
  all: () => true,
  starred: row => row.starred,
  shortlisted: (row, rank) => rank.has(row.id),
  reviewed: row => Boolean(row.feedback),
};

const brandChecks = {
  any: () => true,
  passed: row => row.brand.compliant === true,
  flagged: row => row.brand.compliant === false,
  pending: row => row.brand.compliant == null,
};

export function filterRows(rows, filters, ranks) {
  const query = filters.query.trim().toLowerCase();
  const minimum = Number(filters.minimum);
  const byRank = (a, b) => (ranks.get(a.id) ?? ranks.size + 1) - (ranks.get(b.id) ?? ranks.size + 1);
  const sort = {
    draft: (a, b) => a.id - b.id,
    rank: (a, b) => byRank(a, b) || overall(b) - overall(a),
    customer: (a, b) => b.customer.score - a.customer.score,
    brand: (a, b) => b.brand.score - a.brand.score,
    overall: (a, b) => overall(b) - overall(a) || byRank(a, b),
    shortest: (a, b) => a.count - b.count,
  }[filters.sort];
  return rows.filter(row =>
    viewChecks[filters.view](row, ranks) && brandChecks[filters.brand](row) &&
    row.customer.score >= minimum &&
    [row.text, row.customer.reason, row.brand.reason].some(value => value.toLowerCase().includes(query))
  ).sort((first, second) => sort(first, second) || first.id - second.id);
}

export function ReviewFilters({ filters, onChange, rows, shown, canReview }) {
  function set(field) {
    return event => onChange({ ...filters, [field]: event.target.value });
  }
  return <div className="review-filters">
    <div className="tabs filter-tabs" role="group" aria-label="Headline views">
      {[
        ["all", "All headlines"],
        ["shortlisted", "Shortlisted"],
        ["starred", `Starred ${rows.filter(row => row.starred).length}`],
        ...(canReview ? [["reviewed", "Has feedback"]] : []),
      ].map(([key, label]) => <button key={key} type="button" aria-pressed={filters.view === key}
        onClick={() => onChange({ ...filters, view: key })}>{label}</button>)}
    </div>
    <div className="filter-fields">
      <label>Search headlines and reviews
        <input type="search" value={filters.query} onChange={set("query")} placeholder="e.g. appointment" /></label>
      <label>Brand status<select value={filters.brand} onChange={set("brand")}>
        <option value="any">Any status</option><option value="passed">Passed</option>
        <option value="flagged">Flagged</option><option value="pending">Needs manual review</option>
      </select></label>
      <label>Minimum customer score<select value={filters.minimum} onChange={set("minimum")}>
        <option value="">Any score</option><option value="6">6+</option><option value="7">7+</option>
        <option value="8">8+</option><option value="9">9+</option><option value="10">10 only</option>
      </select></label>
      <label>Sort by<select value={filters.sort} onChange={set("sort")}>
        <option value="draft">Draft order</option><option value="rank">Moderator rank</option>
        <option value="customer">Customer score</option><option value="brand">Brand score</option>
        <option value="overall">Overall score</option><option value="shortest">Fewest characters</option>
      </select></label>
    </div>
    <div className="filter-footer"><span role="status">Showing {shown} of {rows.length}</span>
      <button type="button" className="text-button" onClick={() => onChange(defaults)}>Reset filters</button></div>
  </div>;
}
