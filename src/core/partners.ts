// Projects that agreed to share their work with this map.
export const partners = {
  kothay: { name: 'TrainKothay', site: 'https://trainkothay.com/' },
  kothai: { name: 'TrainKothai', site: 'https://trainkothai.com/' },
}

// Runs in the last 30 days, average minutes late, share on time and the date.
export type Usual = [runs: number, late: number, onTime: number, asof: string]

// TrainKothai had no page for these services on 27 December 2026.
const unlisted = /^(?:[78]|10\d|110|12\d|13[89]|140|2[234]\d|37\d|45[56])$/

export const livePages = (num: string) => [
  { name: partners.kothay.name, url: partners.kothay.site + num + '/' },
  ...(unlisted.test(num)
    ? []
    : [{ name: partners.kothai.name, url: partners.kothai.site + 'track/' + num }]),
]

// A few averages are pushed up by one very late run, so don't state long
// delays to the minute.
export function usualDelay([, late]: Usual) {
  if (late < 5) return 'Usually close to time'
  if (late > 240) return 'Over 4 hours late on average'
  if (late < 90) return late + ' min late on average'
  const hours = Math.floor(late / 60),
    minutes = late % 60
  return hours + ' h ' + (minutes ? minutes + ' min ' : '') + 'late on average'
}
