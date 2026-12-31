import { request } from './client'
import type { PublicProfileData } from './types'
import type { BeltDTO, BeltPromotionDTO, MilestoneDTO, NextBeltDTO, PractitionerDTO, PractitionerLook } from '@dojo/shared'

export const profile = {
  getPublicProfile: (username: string) =>
    request<PublicProfileData>(`/u/${username}`),

  getBelts: () =>
    request<{ belt: BeltDTO; record: BeltPromotionDTO[]; next: NextBeltDTO | null; milestones: MilestoneDTO[] }>('/belts'),

  getPractitioner: () => request<PractitionerDTO>('/recognition/practitioner'),

  updatePractitionerLook: (look: PractitionerLook) =>
    request<{ look: PractitionerLook }>('/recognition/practitioner/look', {
      method: 'PUT',
      body: JSON.stringify(look),
    }),

  getPreferences: () =>
    request<{
      reminderEnabled: boolean
      reminderHour: number
      email: string | null
      level: string
      interests: string[]
      randomness: number
      goalWeeklyTarget: number
      profilePrivate: boolean
    }>('/preferences'),

  updatePreferences: (prefs: {
    reminderEnabled?: boolean
    reminderHour?: number
    email?: string | null
    level?: string
    interests?: string[]
    randomness?: number
    goalWeeklyTarget?: number
    timeZone?: string
    profilePrivate?: boolean
  }) =>
    request<{ ok: boolean }>('/preferences', {
      method: 'PUT',
      body: JSON.stringify(prefs),
    }),

  requestAccess: (githubHandle: string, reason?: string) =>
    request<{ ok: boolean }>('/access-requests', {
      method: 'POST',
      body: JSON.stringify({ githubHandle, reason }),
    }),
}
