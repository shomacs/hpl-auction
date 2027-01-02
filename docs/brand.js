const crestArt = {
  warriors: '<path d="M60 4 108 18V58C108 86 88 106 60 117 32 106 12 86 12 58V18Z" fill="#06302E"/><path d="M60 11 101 23V58C101 82 84 99 60 109 36 99 19 82 19 58V23Z" fill="#12897E"/><path d="M60 11V109C36 99 19 82 19 58V23Z" fill="#0B6F67"/><path d="M60 18C78 18 88 30 88 46V66C88 78 81 88 69 95L66 72 74 64 84 60V53L68 57 64 64H56L52 57 36 53V60L46 64 54 72 51 95C39 88 32 78 32 66V46C32 30 42 18 60 18Z" fill="#F4F1E6"/><path d="M56 18.300H64V52H56Z" fill="#12897E"/><path d="M57 70H63L65.500 97 60 100 54.500 97Z" fill="#F4F1E6"/>',
  smashers: '<path d="M60 3 110 31V89L60 117 10 89V31Z" fill="#24104F"/><path d="M60 11 103 35V85L60 109 17 85V35Z" fill="#6A3FD0"/><path d="M72 14 75 27 87 19 84 32 99 31 89 42 103 50 88 54 95 68 79 62 76 78 66 65 53 73 56 57 41 54 54 45 44 32 60 34Z" fill="#FFC93C"/><g transform="translate(3 -3) rotate(45 60 60)"><path d="M48 24Q60 15 72 24V70L64 80H56L48 70Z" fill="#fff" stroke="#24104F" stroke-width="5" stroke-linejoin="round"/><path d="M60 21.500Q66 21.500 69.500 25V69L63 77.500H60Z" fill="#D5C8F7"/><path d="M55 77H65V104Q60 107.500 55 104Z" fill="#24104F"/><path d="M55 84H65M55 91H65M55 98H65" stroke="#FFC93C" stroke-width="2.600"/></g><g transform="translate(3 4)"><circle cx="43" cy="33" r="12" fill="#fff" stroke="#24104F" stroke-width="4"/><g transform="rotate(28 43 33)" fill="none" stroke="#6A3FD0"><path d="M41.6 23.3V42.7M44.4 23.3V42.7" stroke-width="1.7"/><path d="M38.4 27.4H41.6M44.4 27.4H47.6M38.4 31.1H41.6M44.4 31.1H47.6M38.4 34.9H41.6M44.4 34.9H47.6M38.4 38.6H41.6M44.4 38.6H47.6" stroke-width="1.7"/></g></g>',
  blasters: '<path d="M60 3 78 14 108 12V56C108 86 88 106 60 117 32 106 12 86 12 56V12L42 14Z" fill="#4A0B0B"/><path d="M60 11 76 21 101 19.500V56C101 82 84 99 60 109 36 99 19 82 19 56V19.500L44 21Z" fill="#D8322A"/><path d="M62 20C64 34 84 40 85 64 86 86 74 98 60 98 46 98 34 87 35 69 35 58 42 52 43 42 49 46 51 50 52 55 60 46 64 34 62 20Z" fill="#FFB52E"/><circle cx="60" cy="74" r="20" fill="#fff"/><g transform="rotate(28 60 74)" fill="none" stroke="#D8322A"><path d="M57.2 54.6V93.4M62.8 54.6V93.4" stroke-width="2.6"/><path d="M50.8 62.8H57.2M62.8 62.8H69.2M50.8 70.2H57.2M62.8 70.2H69.2M50.8 77.8H57.2M62.8 77.8H69.2M50.8 85.2H57.2M62.8 85.2H69.2" stroke-width="2.6"/></g>',
  sunrisers: '<circle cx="60" cy="60" r="57" fill="#4A2206"/><circle cx="60" cy="60" r="50" fill="#F2A01E"/><g fill="#FFE3A0"><path d="M57 14H63L62 30H58Z"/><path d="M57 14H63L62 30H58Z" transform="rotate(30 60 68)"/><path d="M57 14H63L62 30H58Z" transform="rotate(-30 60 68)"/><path d="M57 14H63L62 30H58Z" transform="rotate(60 60 68)"/><path d="M57 14H63L62 30H58Z" transform="rotate(-60 60 68)"/></g><path d="M28 70A32 32 0 0 1 92 70Z" fill="#FFF6DF"/><path d="M9.800 70H110.200A51 51 0 0 1 9.800 70Z" fill="#C8501A"/><path d="M7 66H113V75.500H7Z" fill="#4A2206"/><path d="M26 84H94V89H26ZM40 96H80V101H40Z" fill="#F2A01E"/><path d="M42 45H48.500V72H42ZM56.750 45H63.250V72H56.750ZM71.500 45H78V72H71.500ZM44 39.500H58.500V43H44ZM61.500 39.500H76V43H61.500Z" fill="#4A2206"/>'
}
const leagueArt = '<g fill="currentColor"><path d="M0 0H13V17H27V0H40V48H27V29H13V48H0Z"/><path fill-rule="evenodd" d="M46 0H70A16.500 16.500 0 0 1 70 33H59V48H46ZM59 11.500V21.500H69A5 5 0 0 0 69 11.500Z"/><path d="M92 0H105V36H130V48H92Z"/></g><circle cx="120" cy="19" r="11" fill="#D8322A"/><g transform="rotate(28 120 19)" fill="none" stroke="#fff"><path d="M118.46 8.33V29.67M121.54 8.33V29.67" stroke-width="1.5"/><path d="M114.94 12.84H118.46M121.54 12.84H125.06M114.94 16.91H118.46M121.54 16.91H125.06M114.94 21.09H118.46M121.54 21.09H125.06M114.94 25.16H118.46M121.54 25.16H125.06" stroke-width="1.5"/></g>'
const identities = {
  'Horizon Warriors': {art: 'warriors', field: '#0B5F58', accent: '#12897E', text: '#FFFFFF'},
  'Horizon Smashers': {art: 'smashers', field: '#4B2AA3', accent: '#6A3FD0', text: '#FFFFFF'},
  'SH Blasters': {art: 'blasters', field: '#B4231C', accent: '#D8322A', text: '#FFFFFF'},
  'SunRisers Horizon': {art: 'sunrisers', field: '#F2A01E', accent: '#F2A01E', text: '#2B1403'}
}
const guestFields = ['#1D5B96', '#8A2460', '#4F6318', '#7A4522', '#3F4F9E', '#1F6F4A', '#6B3A78', '#4A5965']
const initials = name => name.trim().split(/\s+/).map(word => Array.from(word)[0]).join('').slice(0, 2).toUpperCase()
const escapeText = value => value.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')
function teamIdentity(name, index) {
  if (Object.hasOwn(identities, name)) return identities[name]
  const field = guestFields[index % guestFields.length]
  return {art: null, field, accent: field, text: '#FFFFFF'}
}
function monogramArt(name, field) {
  return `<path d="M60 4 108 18V58C108 86 88 106 60 117 32 106 12 86 12 58V18Z" fill="#18222C"/><path d="M60 11 101 23V58C101 82 84 99 60 109 36 99 19 82 19 58V23Z" fill="${field}"/><text x="60" y="73" text-anchor="middle" fill="#FFFFFF" font-size="40" font-weight="800">${escapeText(initials(name))}</text>`
}
function teamCrest(name, index) {
  const identity = teamIdentity(name, index)
  const art = identity.art ? crestArt[identity.art] : monogramArt(name, identity.field)
  return `<svg class="crest" role="img" aria-label="${escapeText(name)} logo" viewBox="0 0 120 120">${art}</svg>`
}
function leagueMark() {
  return `<svg class="league-mark" role="img" aria-label="HPL" viewBox="-1 -1 133 50">${leagueArt}</svg>`
}
export {crestArt, leagueArt, identities, teamIdentity, teamCrest, leagueMark}
