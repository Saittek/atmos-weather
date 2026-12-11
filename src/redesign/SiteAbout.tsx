/** Collapsed "About Solara" row at the bottom of Today — opens on tap; still readable by search engines. */
const GUIDES: [string, string][] = [
  ['/guides/reading-weather-radar', 'How to read weather radar'],
  ['/guides/wind-chill-and-extreme-cold', 'Wind chill and extreme cold'],
  ['/guides/storm-safety', 'Severe storm safety'],
  ['/guides/aurora-forecast', 'Reading an aurora forecast'],
  ['/guides/where-forecasts-come-from', 'Where Solara’s data comes from'],
]

export function SiteAbout() {
  return (
    <details className="sx-about">
      <summary>About Solara &amp; weather guides</summary>
      <p>
        Solara is a free weather app for Canada and the United States, made by an independent developer in
        Saskatchewan. Canadian forecasts come from Environment and Climate Change Canada’s GEM model, with live
        Environment Canada and NEXRAD radar, official severe weather alerts, wind chill and winter driving outlooks,
        storm chaser tools, and aurora forecasts.
      </p>
      <h3>Weather guides</h3>
      <ul>
        {GUIDES.map(([href, label]) => (
          <li key={href}>
            <a href={href}>{label}</a>
          </li>
        ))}
      </ul>
      <nav className="sx-legal" aria-label="About Solara">
        <a href="/guides/">All guides</a>
        <a href="/about">About</a>
        <a href="/contact">Contact</a>
        <a href="/support">Support</a>
        <a href="/privacy">Privacy</a>
      </nav>
    </details>
  )
}
