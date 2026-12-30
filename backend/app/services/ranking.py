"""One scoring policy for generation, saved boards and exports."""

SHORTLIST_SIZE = 5


def overall_score(row):
    return (row["customer"]["score"] + row["brand"]["score"]) / 2


def moderator_pool(rows):
    """Keep the entire fifth-place tie so the moderator can choose among equals."""
    approved = [{**row, "overall_score": overall_score(row)}
                for row in rows if row["brand"]["compliant"] is True]
    approved.sort(key=lambda row: -row["overall_score"])
    if len(approved) < SHORTLIST_SIZE:
        return [], []
    cutoff = approved[SHORTLIST_SIZE - 1]["overall_score"]
    eligible = [row for row in approved if row["overall_score"] >= cutoff]
    required = [row["id"] for row in eligible if row["overall_score"] > cutoff]
    return eligible, required
