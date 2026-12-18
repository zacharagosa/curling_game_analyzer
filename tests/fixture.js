import { slotTeam, recalculate } from '../shared/curling.js'
export function fixture() {
  const ends = [2, -1, 0, -2].map((points, i) => {
    const hammer = i === 0 || i >= 2 ? 'Red' : 'Yellow'
    return {
      number: i + 1,
      observedHammer: hammer,
      direction: i % 2 ? 'Home' : 'Away',
      points,
      source: 'scoreboard',
      shots: Array.from({ length: 16 }, (_, k) => {
        const color = slotTeam(hammer, k + 1)
        return {
          at: 50 + i * 650 + k * 40,
          rock: k + 1,
          color,
          grade: k % 3 ? 75 : 50,
          confidence: k % 4 ? 'High' : 'Low',
          back: 3.6,
          hog: 13.8,
          after: { count: 1, lying: color, ring: '4ft', guarded: k % 3 === 0, summary: 'Test board' },
          called: k < 5 ? 'Guard' : 'Draw',
          actual: 'Draw',
          why: 'Test execution',
        }
      }),
    }
  })
  return recalculate({
    id: 'fixture',
    created: '2026-01-01',
    config: {
      video: 'abcdefghijk',
      upload: 'fixture',
      start: 0,
      end: 2700,
      ends: 4,
      hammer: 'Red',
      sheet: 2,
      quality: 'Standard',
      red: '',
      yellow: '',
    },
    title: 'Wednesday League',
    ends,
  })
}
