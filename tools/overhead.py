"""Decode a club-owned recording to the same deterministic scanner as the browser."""
import argparse
import json
from pathlib import Path
import subprocess
import sys


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("recording", type=Path)
    parser.add_argument("--start", type=int, default=0, help="first second in the recording")
    parser.add_argument("--stop", type=int, help="last second in the recording")
    parser.add_argument("--home", type=float, nargs=3, default=(135, 156, 140), metavar=("X","Y","R"))
    parser.add_argument("--away", type=float, nargs=3, default=(864, 131, 139), metavar=("X","Y","R"))
    args = parser.parse_args()
    if not args.recording.is_file():
        parser.error("Provide a local recording file.")
    path = str(args.recording.resolve())
    info = json.loads(subprocess.check_output([
        "ffprobe", "-v", "error", "-protocol_whitelist", "file", "-select_streams", "v:0",
        "-show_entries", "stream=width,height:format=duration", "-of", "json", path
    ]))
    video = info["streams"][0]
    if abs(video["width"] / video["height"] - 16 / 9) > .09:
        parser.error("Expected a four-camera 16:9 recording.")
    stop = min(int(float(info["format"]["duration"])), args.stop or 86400)
    if not 0 <= args.start < stop <= 86400:
        parser.error("Check start and stop seconds.")
    cameras = []
    for i, (x, y, r) in enumerate((args.home, args.away)):
        if not (512*i <= x < 512*(i+1) and 0 <= y <= 288 and 70 <= r <= 200):
            parser.error("Use button X, Y and outer radius on a 1024 x 288 crop.")
        cameras.append(dict(x=x, y=y, r=r))
    # No pixels written to disk. Node receives only the two overhead panels.
    decode = ["ffmpeg", "-nostdin", "-loglevel", "error", "-protocol_whitelist", "file",
              "-ss", str(args.start), "-i", path, "-t", str(stop - args.start), "-an",
              "-vf", "fps=5,crop=iw:ih/2:0:ih/2,scale=1024:288",
              "-f", "rawvideo", "-pix_fmt", "rgba", "pipe:1"]
    with subprocess.Popen(decode, stdout=subprocess.PIPE) as process:
        try:
            cmd = ["node", str(Path(__file__).with_name("scan-frames.mjs")),
                   str(args.start), json.dumps(cameras)]
            rows = json.loads(subprocess.check_output(cmd, stdin=process.stdout))
        finally:
            process.stdout.close()
        if process.wait():
            sys.exit("Could not decode the full recording.")
    if not rows:
        sys.exit("No deliveries detected. Check calibration and scan range.")
    if len(rows) > 192:
        sys.exit("Too many detections. Use --start and --stop to isolate a game.")
    json.dump(dict(title=args.recording.stem[:150], video=None, red="Red", yellow="Yellow",
                   sheet=1, ends=8, start=args.start, end=stop, rows=rows), sys.stdout)


if __name__ == "__main__":
    main()
