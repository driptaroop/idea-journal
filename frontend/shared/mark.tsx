export function Mark({
  reverse = false,
  symbol = false,
}: {
  reverse?: boolean;
  symbol?: boolean;
}) {
  const tone = reverse ? "reverse" : "color";
  return symbol ? (
    <img
      className="bookwing"
      src={"/symbol-" + tone + ".svg"}
      width={64}
      height={64}
      alt=""
    />
  ) : (
    <picture className="idea-journal-logo">
      <source media="(max-width: 520px)" srcSet={"/symbol-" + tone + ".svg"} />
      <img src={"/horizontal-" + tone + ".svg"} alt="Idea Journal" />
    </picture>
  );
}
