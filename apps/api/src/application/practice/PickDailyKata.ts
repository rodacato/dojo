import type { UserId } from '../../domain/shared/types'
import type { UserPreferencesPort } from '../../domain/identity/ports'
import { pickDailyKata, type DailyCandidate, type DailyKataCandidatesPort } from '../../domain/practice/daily-kata'
import { startOfDay } from '../../domain/practice/practice-day'

interface Deps {
  dailyKatas: DailyKataCandidatesPort
  preferencesRepo: UserPreferencesPort
}

export class PickDailyKata {
  constructor(private readonly deps: Deps) {}

  async execute(userId: UserId, timeZone: string, now: Date = new Date()): Promise<DailyCandidate | null> {
    const [pool, prefs] = await Promise.all([
      this.deps.dailyKatas.findDailyCandidates(userId, startOfDay(now, timeZone)),
      this.deps.preferencesRepo.findByUserId(userId),
    ])
    return pickDailyKata(pool, userId, now, prefs, timeZone)
  }
}
