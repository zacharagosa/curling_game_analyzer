import { width, height, detector, Tracker } from '../shared/vision.js'

// Never attach an uncropped stream to a video or canvas. Region Capture
// rejects crops targeting a different tab. No microphone or tab audio.
async function sharePlayer(element, signal, onEnd) {
  if (!navigator.mediaDevices?.getDisplayMedia || !window.CropTarget)
    throw Error(
      'Tab cropping is unavailable. Use desktop Chrome or Edge over HTTPS, or choose a local recording.',
    )
  const stream = await navigator.mediaDevices.getDisplayMedia({
    audio: false,
    preferCurrentTab: true,
    selfBrowserSurface: 'include',
    surfaceSwitching: 'exclude',
    video: { displaySurface: 'browser' },
  })
  const release = () => stream.getTracks().forEach((track) => track.stop())
  if (signal.aborted) {
    release()
    signal.throwIfAborted()
  }
  signal.addEventListener('abort', release, { once: true })
  const [track] = stream.getVideoTracks()
  track.addEventListener('ended', onEnd, { once: true })
  if (track.getSettings().displaySurface !== 'browser' || !track.cropTo)
    throw Error('Choose this Endwise tab to share only the player area.')
  try {
    await track.cropTo(await window.CropTarget.fromElement(element))
  } catch {
    throw Error('Unable to isolate the player. Share this Endwise tab in desktop Chrome or Edge.')
  }
  signal.throwIfAborted()
  const video = document.createElement('video')
  video.muted = true
  video.playsInline = true
  video.srcObject = stream
  signal.addEventListener(
    'abort',
    () => {
      video.srcObject = null
    },
    { once: true },
  )
  await video.play()
  return video
}

export async function scanPlayback({
  element,
  local,
  signal,
  clock,
  playing,
  stop,
  preview,
  cameras,
  report,
  detected,
  from,
  until,
}) {
  const source = local || (await sharePlayer(element, signal, () => stop('Sharing stopped.')))
  signal.throwIfAborted()
  const ctx = preview.current.getContext('2d', { willReadFrequently: true })
  const tracker = new Tracker(),
    read = detector()
  let last = -1,
    bad = 0,
    previousCalibration
  function tick() {
    const now = clock()
    if (!Number.isFinite(now) || now < from) {
      tracker.reset()
      return
    }
    if (now >= until || source.ended) return stop('End of range.')
    if (!source.videoWidth || source.readyState < 2) return
    if (cameras.current !== previousCalibration) {
      previousCalibration = cameras.current
      tracker.reset()
    } else if (now >= last && now - last < 0.15) return
    const w = source.videoWidth,
      h = source.videoHeight
    if (Math.abs(w / h - 16 / 9) > 0.09)
      return stop(
        'The player is clipped or the recording is not 16:9. Keep the whole player visible.',
      )
    const calibration = cameras.current
    ctx.drawImage(source, 0, h / 2, w, h / 2, 0, 0, width, height)
    const boards = read(ctx.getImageData(0, 0, width, height).data, calibration)
    last = now
    if (!boards) {
      tracker.reset()
      report(now, null)
      if (++bad >= 30)
        stop('No clear ice visible. Check playback, camera layout and screen sharing permissions.')
      return
    }
    bad = 0
    for (const [i, c] of calibration.entries()) {
      ctx.strokeStyle = '#55fff5'
      ctx.lineWidth = 2
      ctx.beginPath()
      ctx.arc(c.x, c.y, c.r, 0, 2 * Math.PI)
      ctx.stroke()
      ctx.fillStyle = '#55fff5'
      ctx.fillRect(c.x - 3, c.y - 3, 6, 6)
      for (const s of boards[i]) {
        ctx.beginPath()
        ctx.arc(
          c.x + ((s.x * c.r) / 6) * (i ? 1 : -1),
          c.y + (s.y * c.r) / 6,
          c.r * 0.095,
          0,
          2 * Math.PI,
        )
        ctx.strokeStyle = s.color === 'Red' ? '#ff5252' : '#ffe930'
        ctx.stroke()
      }
    }
    report(now, boards)
    if (!playing()) {
      tracker.reset()
      return
    }
    const row = tracker.feed(now, boards)
    if (row) detected(row)
  }
  const timer = setInterval(() => {
    try {
      tick()
    } catch {
      stop('Unable to read this video. Try an authorized local recording.')
    }
  }, 65)
  signal.addEventListener(
    'abort',
    () => {
      clearInterval(timer)
      ctx.clearRect(0, 0, width, height)
    },
    { once: true },
  )
}
