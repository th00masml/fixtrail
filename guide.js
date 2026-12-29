// The address #bugs opens the guide; every other address opens the tool. Runs before the first paint.
{
  const root = document.documentElement, title = document.title
  const turn = () => {
    const guide = location.hash === '#bugs'
    root.classList.toggle('tool', !guide); root.lang = guide ? 'pl' : 'en'
    document.title = guide ? 'Od błędu do zabezpieczenia: jak prowadzić dziennik błędów' : title
  }
  turn(); addEventListener('hashchange', () => { turn(); scrollTo(0, 0) })
}
