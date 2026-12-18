// Only named profiles may be requested from the browser. Server keys stay on the server.
export const modelProfiles = ['classic', 'neon-astra']
export const neon = 'gemini-4-neon'
export const astra = ['gpt-6.3-astra', 'gpt-6.2-astra', 'gpt-6-astra']
export const defaultProfile = () => 'classic'

export function profileLabel(profile, source) {
  if (profile !== 'neon-astra') return 'Classic'
  return source === 'youtube' ? 'Neon + Astra' : 'Astra'
}
