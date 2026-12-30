import { useState } from "react";
import { SlidersHorizontal, Star, Search } from "lucide-react";
export const defaults = { query: "", view: "shortlisted", brand: "any", minimum: "", sort: "rank" };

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
    [row.text, row.description || "", row.customer.reason, row.brand.reason].some(value => value.toLowerCase().includes(query))
  ).sort((first, second) => sort(first, second) || first.id - second.id);
}

export function ReviewFilters({ filters, onChange, rows, shown, canReview }) {
  const [expanded, setExpanded] = useState(false);
  const active = filters.query || filters.brand !== "any" || filters.minimum || filters.sort !== "rank";
  const set = field => event => onChange({ ...filters, [field]: event.target.value });
  return <>
    <div className="view-bar split">
      <div className="view-tabs" role="group" aria-label="Headline views">
        {[["shortlisted", "Top 5"], ["all", "All headlines"], ["starred", "Starred"],
          ...(canReview ? [["reviewed", "Feedback"]] : [])].map(([key, label]) =>
          <button key={key} aria-pressed={filters.view === key} onClick={() => onChange({ ...filters, view: key })}>
            {key === "starred" && <Star />} {label}
            {key !== "shortlisted" && <span className="count">{rows.filter(row => viewChecks[key](row)).length}</span>}
          </button>)}
      </div>
      <button className="soft-btn" aria-expanded={expanded} onClick={() => setExpanded(!expanded)}>
        <SlidersHorizontal /> Filters{active && " •"}
      </button>
    </div>
    {expanded && <div className="paper filter-grid enter">
      <label>Search ads and reviews<div className="search-field"><Search />
        <input type="search" value={filters.query} onChange={set("query")} placeholder="Search copy or reasons" /></div></label>
      <label>Brand status<select value={filters.brand} onChange={set("brand")}>
        <option value="any">Any status</option><option value="passed">Passed</option>
        <option value="flagged">Flagged</option><option value="pending">Manual review</option>
      </select></label>
      <label>Customer score<select value={filters.minimum} onChange={set("minimum")}>
        <option value="">Any score</option>{[6,7,8,9,10].map(n => <option key={n} value={n}>{n === 10 ? "10 only" : n+"+"}</option>)}
      </select></label>
      <label>Sort by<select value={filters.sort} onChange={set("sort")}>
        <option value="rank">Moderator rank</option><option value="overall">Overall score</option>
        <option value="draft">Draft order</option><option value="customer">Customer score</option>
        <option value="brand">Brand score</option><option value="shortest">Fewest characters</option>
      </select></label>
    </div>}
    {(active || expanded) && <div className="split hint"><span role="status">Showing {shown} of {rows.length} headlines</span>
      <button className="text-button" onClick={() => onChange({...defaults, view:filters.view})}>Reset filters</button></div>}
  </>;
}
