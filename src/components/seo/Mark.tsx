/** Square app mark for ImageResponse: a red B on the board's background. */
export function Mark({ size }: { size: number }) {
  return (
    <div
      style={{
        width: "100%",
        height: "100%",
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        background: "#070b10",
        color: "#fb4d5a",
        fontSize: size * 0.7,
        fontWeight: 700,
        lineHeight: 1,
      }}
    >
      B
    </div>
  );
}
