// Prepare the range only. The signed-in member still starts playback and
// grants tab sharing explicitly. A test link never starts a model job.
export function scanPreset(params) {
  const video = params.get('scan')
  if (!video || !/^[\w-]{11}$/.test(video)) return null
  const start = Number(params.get('from') || 0)
  const end = Number(params.get('to'))
  const sheet = Number(params.get('sheet') || 1)
  if (
    ![start, end, sheet].every(Number.isInteger) ||
    start < 0 ||
    end > 86400 ||
    start >= end ||
    sheet < 1 ||
    sheet > 99
  )
    return null
  return { video, start, end, sheet }
}

// Count distinct media seconds, not elapsed wall time. Replays cannot fill
// gaps. "Ice" means the frame passed the detector's basic brightness test.
export function scanStats() {
  const seen = new Set(),
    ice = new Set(),
    detections = []
  let frames = 0
  return {
    frame(t, visible) {
      frames++
      seen.add(Math.floor(t))
      if (visible) ice.add(Math.floor(t))
    },
    detected(row) {
      // Editor updates replace the boards. Keep the original observation.
      detections.push(row)
    },
    summary() {
      return { frames, sampledSeconds: seen.size, iceSeconds: ice.size, detections }
    },
  }
}
