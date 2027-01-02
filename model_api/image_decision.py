def classify_compost_score(score: float, threshold: float, review_margin: float) -> str:
    if not 0 <= score <= 1:
        raise ValueError("score must be between 0 and 1")
    if not 0 <= threshold <= 1 or not 0 <= review_margin <= min(threshold, 1 - threshold):
        raise ValueError("threshold/review_margin is outside the valid range")
    if score >= threshold + review_margin:
        return "kompos"
    if score <= threshold - review_margin:
        return "bukan_kompos"
    return "review"
