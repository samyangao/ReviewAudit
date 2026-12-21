export default function Stars({
  rating,
  size = "sm",
}: {
  rating: number | null | undefined;
  size?: "sm" | "md" | "lg";
}) {
  if (rating == null) {
    return (
      <span className={`stars stars-${size} stars-none`} aria-label="No star rating">
        ☆☆☆☆☆
      </span>
    );
  }
  const rounded = Math.max(1, Math.min(5, Math.round(rating)));
  return (
    <span className={`stars stars-${size}`} role="img" aria-label={`${rounded} out of 5 stars`}>
      {[1, 2, 3, 4, 5].map((i) => (
        <span key={i} className={i <= rounded ? "star on" : "star off"}>
          ★
        </span>
      ))}
    </span>
  );
}
