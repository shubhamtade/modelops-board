/** Fixed, pointer-less animated aurora + soft grid + noise. Colours adapt to light/dark via CSS. */
export default function AuroraBackground() {
  return (
    <div className="fx-bg" aria-hidden="true">
      <div className="fx-blob b1" />
      <div className="fx-blob b2" />
      <div className="fx-blob b3" />
      <div className="fx-grid" />
      <div className="fx-noise" />
    </div>
  )
}
